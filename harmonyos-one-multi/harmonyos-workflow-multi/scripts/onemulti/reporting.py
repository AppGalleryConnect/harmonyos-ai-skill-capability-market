"""从一多任务账本和证据索引生成确定性的 HTML 报告数据与页面片段。"""

from __future__ import annotations

import base64
from collections import defaultdict
from copy import deepcopy
from html import escape
import json
import mimetypes
from pathlib import Path
import re
from typing import Any

from .ledger import validate_ledger, verification_status
from .test_backend import report_projection


class ReportError(ValueError):
    """报告输入、聚合或模板无效。"""


STATUS_LABELS = {
    "passed": "通过",
    "failed": "未通过",
    "incomplete": "验证未完成",
    "not_verified": "未验证",
    "not_applicable": "跳过",
    "modified": "已修改",
    "not_modified": "未修改",
    "blocked": "阻塞",
    "pending": "待处理",
    "executing": "执行中",
    "completed": "已完成",
    "stopped": "已停止",
    "not_run": "未执行",
}
SAFE_TOKEN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
IMAGE_MIMES = {"image/png", "image/jpeg", "image/webp", "image/gif"}
REASON_LABELS = {
    "command_failed": "命令执行失败",
    "multimodal_declined_by_user": "未进行多模态验证（用户跳过）",
    "representative_device_unavailable": "没有可用的代表性目标设备",
}
def load_object(path: Path) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise ReportError(f"无法读取 {path}: {error}") from error
    if not isinstance(value, dict):
        raise ReportError(f"{path} 顶层必须是 JSON 对象")
    return value


def load_inputs(om_root: Path) -> tuple[dict[str, Any], dict[str, Any]]:
    ledger = load_object(om_root / "decisions.json")
    errors = validate_ledger(ledger)
    if errors:
        raise ReportError("decisions.json 无效: " + "; ".join(errors))
    index = load_object(om_root / "evidence" / "index.json")
    validate_evidence(index, ledger, om_root)
    return ledger, index


def validate_evidence(index: dict[str, Any], ledger: dict[str, Any], om_root: Path) -> None:
    if set(index) != {"schemaVersion", "taskId", "entries"} or index.get("schemaVersion") != 3:
        raise ReportError("evidence/index.json 顶层结构或 schemaVersion 无效")
    if index.get("taskId") != ledger["task"]["taskId"]:
        raise ReportError("evidence/index.json 与 decisions.json 的 taskId 不一致")
    entries = index.get("entries")
    if not isinstance(entries, list):
        raise ReportError("evidence/index.json.entries 必须是数组")

    issues = {item["issueId"]: item for item in ledger["issues"]}
    decision_ids = {
        item["decisionId"] for item in ledger["decisions"]
        if isinstance(item, dict) and isinstance(item.get("decisionId"), str)
    }
    plan_keys = {
        (issue["issueId"], plan["form"], plan["checkId"])
        for issue in ledger["issues"]
        for plan in issue.get("verification", [])
    }
    evidence_ids: set[str] = set()
    for entry in entries:
        if not isinstance(entry, dict):
            raise ReportError("evidence entries 中存在非对象")
        evidence_id = entry.get("evidenceId")
        if not isinstance(evidence_id, str) or not evidence_id or evidence_id in evidence_ids:
            raise ReportError(f"evidenceId 缺失或重复: {evidence_id}")
        evidence_ids.add(evidence_id)
        if not {"type", "round", "links"} <= set(entry):
            raise ReportError(f"{evidence_id} 缺少 type/round/links")
        if not isinstance(entry.get("type"), str) or not entry["type"]:
            raise ReportError(f"{evidence_id}.type 必须是非空字符串")
        round_number = entry.get("round")
        if round_number is not None and (
            not isinstance(round_number, int) or isinstance(round_number, bool)
            or not 1 <= round_number <= 5
        ):
            raise ReportError(f"{evidence_id}.round 必须为 null 或 1..5")
        if ("data" in entry) == ("path" in entry):
            raise ReportError(f"{evidence_id} 必须且只能包含 data 或 path")
        if "data" in entry and not isinstance(entry["data"], dict):
            raise ReportError(f"{evidence_id}.data 必须是对象")
        if not isinstance(entry.get("links"), list):
            raise ReportError(f"{evidence_id}.links 必须是数组")
        for link in entry["links"]:
            if not isinstance(link, dict) or not link:
                raise ReportError(f"{evidence_id} 包含无效 link")
            if "decisionId" in link and link["decisionId"] not in decision_ids:
                raise ReportError(f"{evidence_id} 引用了不存在的 decision")
            if "issueId" not in link:
                if set(link) != {"decisionId"}:
                    raise ReportError(f"{evidence_id} 的 link 缺少有效 issueId/decisionId")
                continue
            if link.get("issueId") not in issues:
                raise ReportError(f"{evidence_id} 引用了不存在的 issue")
            has_plan_key = "form" in link or "checkId" in link
            if has_plan_key and (
                not {"issueId", "form", "checkId"} <= set(link)
                or (link["issueId"], link["form"], link["checkId"]) not in plan_keys
            ):
                raise ReportError(f"{evidence_id} 引用了不存在的验证计划项")
        if "path" in entry:
            if not isinstance(entry["path"], str) or not entry["path"]:
                raise ReportError(f"{evidence_id}.path 必须是非空字符串")
            relative = Path(entry["path"])
            target = (om_root / relative).resolve()
            try:
                target.relative_to(om_root.resolve())
            except ValueError as error:
                raise ReportError(f"{evidence_id} 的文件路径越出 .onemulti") from error
            if not target.is_file():
                raise ReportError(f"{evidence_id} 引用的文件不存在: {relative.as_posix()}")
        if entry["type"] == "screenshot" and not any(
            isinstance(link, dict) and {"issueId", "form", "checkId"} <= set(link)
            for link in entry["links"]
        ):
            raise ReportError(f"{evidence_id} 截图必须关联 issueId/form/checkId")
        if entry["type"] == "verification_result":
            data = entry.get("data")
            if (
                round_number is None or not isinstance(data, dict)
                or not {"status", "reason"} <= set(data)
                or set(data) - {"status", "reason", "method", "repairSummary"}
                or len(entry["links"]) != 1
                or set(entry["links"][0]) != {"issueId", "form", "checkId"}
            ):
                raise ReportError(f"{evidence_id} 验证判定必须包含轮次、结果及单个精确计划关联")
            status = data["status"]
            if not isinstance(status, str) or status not in {"passed", "failed", "not_verified", "not_applicable"}:
                raise ReportError(f"{evidence_id} 验证判定 status 无效")
            reason = data["reason"]
            if (status == "passed" and reason is not None) or (
                status != "passed" and (not isinstance(reason, str) or not reason.strip())
            ):
                raise ReportError(f"{evidence_id} 验证判定 reason 与 status 不一致")
            if "method" in data and data["method"] != "multimodal":
                raise ReportError(f"{evidence_id} 验证判定 method 只接受 multimodal")
            if "repairSummary" in data and (
                data.get("method") != "multimodal"
                or not isinstance(data["repairSummary"], str)
                or not data["repairSummary"].strip()
            ):
                raise ReportError(f"{evidence_id} repairSummary 须为多模态重测前的实际代码修复说明")


def esc(value: object) -> str:
    return escape("" if value is None else str(value), quote=True)


def label(value: str) -> str:
    return STATUS_LABELS.get(value, value)


def human_reason(value: object) -> str:
    if value is None or value == "":
        return "—"
    text = str(value)
    return REASON_LABELS.get(text, text)


def status_class(value: str) -> str:
    if value == "completed":
        return "passed"
    if value == "stopped":
        return "failed"
    if value == "incomplete":
        return "not_verified"
    if value == "blocked":
        return "failed"
    return value if value in {"passed", "failed", "not_verified", "not_applicable"} else "neutral"


def safe_batch_id(batch_id: str) -> str:
    if not SAFE_TOKEN.fullmatch(batch_id):
        raise ReportError(f"batchId 不能用于报告文件名: {batch_id}")
    return batch_id


def batch_for(ledger: dict[str, Any], batch_id: str) -> dict[str, Any]:
    for batch in ledger["batches"]:
        if batch.get("batchId") == batch_id:
            return batch
    raise ReportError(f"批次不存在: {batch_id}")


def issues_for(ledger: dict[str, Any], batch_id: str) -> list[dict[str, Any]]:
    return sorted(
        [item for item in ledger["issues"] if item.get("batchId") == batch_id],
        key=lambda item: item["issueId"],
    )


def entry_batch_ids(entry: dict[str, Any], issue_batches: dict[str, str]) -> set[str]:
    values = {
        issue_batches[link["issueId"]]
        for link in entry.get("links", [])
        if isinstance(link, dict) and link.get("issueId") in issue_batches
    }
    data = entry.get("data")
    if isinstance(data, dict) and isinstance(data.get("batchId"), str):
        values.add(data["batchId"])
    return values


def entries_for(index: dict[str, Any], ledger: dict[str, Any], batch_id: str) -> list[dict[str, Any]]:
    issue_batches = {item["issueId"]: item["batchId"] for item in ledger["issues"]}
    return [
        entry for entry in index["entries"]
        if batch_id in entry_batch_ids(entry, issue_batches)
    ]


def plan_rows(issue: dict[str, Any], evidence: list[dict[str, Any]]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for plan in issue.get("verification", []):
        result = plan
        if issue.get("changeStatus") in {"not_modified", "blocked"}:
            result = {"status": "not_applicable" if issue["changeStatus"] == "not_modified" else "not_verified",
                      "reason": issue.get("notChangedReason") or "未施工或问题阻塞"}
        evidence_ids = sorted({
            entry["evidenceId"]
            for entry in evidence
            if entry.get("type") != "verification_result"
            for link in entry.get("links", [])
            if isinstance(link, dict)
            and link.get("issueId") == issue["issueId"]
            and link.get("form") == plan["form"]
            and link.get("checkId") == plan["checkId"]
        })
        if result["status"] == "passed" and not evidence_ids:
            raise ReportError(
                f"{issue['issueId']}/{plan['form']}/{plan['checkId']} 标记为 passed，"
                "但没有按验证项登记 evidence"
            )
        rows.append({
            **plan,
            "status": result["status"],
            "reason": result.get("reason"),
            "evidenceIds": evidence_ids,
        })
    return rows


def foundation_state(evidence: list[dict[str, Any]]) -> dict[str, Any]:
    framework_phases = {"framework_build", "framework_check"}
    commands = [
        entry for entry in evidence
        if entry.get("type") == "command"
        and isinstance(entry.get("data"), dict)
        and entry["data"].get("phase") in framework_phases | {"step3_foundation"}
    ]
    if not commands:
        return {"status": "not_verified", "evidenceId": None, "exitCode": None}
    # 补测可从第 1 轮重新开始；追加顺序而非轮次最大值决定当前结果。
    latest_round = commands[-1].get("round")
    start = len(commands) - 1
    while start > 0 and commands[start - 1].get("round") == latest_round:
        start -= 1
    commands = commands[start:]
    framework = [entry for entry in commands if entry["data"]["phase"] in framework_phases]
    if framework:
        # 同一轮只允许同一命令的重录覆盖；不同源码根或命令的失败必须保留。
        latest_by_command = {}
        for entry in framework:
            data = entry["data"]
            key = (data["phase"], data.get("cwd", "."), tuple(data.get("argv", [])))
            latest_by_command[key] = entry
        selected = list(latest_by_command.values())
        native = [entry for entry in commands if entry["data"]["phase"] == "step3_foundation"]
        if native:
            selected.append(native[-1])
        failed = next((entry for entry in selected if entry["data"].get("exitCode") != 0), None)
        has_build = any(entry["data"]["phase"] == "framework_build" for entry in framework)
        status = "failed" if failed else "passed" if has_build else "not_verified"
        representative = failed or selected[-1]
        def layer_status(phase: str) -> str:
            entries = [item for item in selected if item["data"]["phase"] == phase]
            if not entries:
                return "not_verified"
            return "failed" if any(item["data"].get("exitCode") != 0 for item in entries) else "passed"

        return {
            "status": status,
            "evidenceId": representative["evidenceId"],
            "exitCode": representative["data"].get("exitCode") if status != "not_verified" else None,
            "framework": True,
            "buildStatus": layer_status("framework_build"),
            "checkStatus": layer_status("framework_check"),
            "nativeStatus": ("failed" if native[-1]["data"].get("exitCode") != 0 else "passed") if native else None,
            "commands": selected,
        }
    latest = commands[-1]
    exit_code = latest["data"].get("exitCode")
    return {
        "status": "passed" if exit_code == 0 else "failed",
        "evidenceId": latest["evidenceId"],
        "exitCode": exit_code,
        "commands": [latest],
    }


def batch_model(
    ledger: dict[str, Any], index: dict[str, Any], om_root: Path, batch_id: str
) -> dict[str, Any]:
    # Bound external reports are read again here, including missing/changed reports.
    # Unbound legacy tasks retain their original evidence-based behavior.
    ledger, index, test_sources = report_projection(om_root, ledger, index)
    batch = batch_for(ledger, batch_id)
    issues = issues_for(ledger, batch_id)
    evidence = entries_for(index, ledger, batch_id)
    test_source = test_sources.get(batch_id)
    pipeline = batch.get("testBackend") == "pipeline" or bool(test_source and test_source.get("backend") == "pipeline")
    if pipeline and not test_source:
        test_source = {"backend": "pipeline", "runs": []}
    latest_run = (test_source.get("runs") or [{}])[-1] if pipeline else {}
    stopped = batch.get("status") == "stopped"
    if not issues and not stopped:
        raise ReportError(f"{batch_id} 没有问题清单，不能生成报告")
    if not stopped and any(item.get("changeStatus") == "pending" for item in issues):
        raise ReportError(f"{batch_id} 仍有 pending 问题，不能生成报告")

    # Pipeline cases are the test contract. Issue associations are views only:
    # a shared page-health case must not be counted once per associated Issue.
    all_rows: list[dict[str, Any]] = deepcopy(latest_run.get("effectiveResults", latest_run.get("results", []))) if pipeline else []
    issue_models: list[dict[str, Any]] = []
    for issue in issues:
        normalized_issue = issue
        if stopped and issue.get("changeStatus") == "pending":
            normalized_issue = deepcopy(issue)
            normalized_issue["changeStatus"] = "blocked"
            normalized_issue["notChangedReason"] = "批次已停止"
        if not pipeline and normalized_issue.get("changeStatus") == "modified" and not normalized_issue.get(
            "verification"
        ):
            raise ReportError(f"{issue['issueId']} 已修改但没有 verification")
        if pipeline:
            rows = [row for row in all_rows if issue["issueId"] in row.get("issueIds", [])]
        else:
            rows = plan_rows(normalized_issue, evidence)
            all_rows.extend({"issueId": issue["issueId"], **row} for row in rows)
        issue_models.append({**deepcopy(normalized_issue), "planRows": rows,
                             **({"testBackend": "pipeline"} if pipeline else {})})

    foundation = foundation_state(evidence)
    statuses = [item["status"] for item in all_rows]
    only_skipped = pipeline and bool(statuses) and all(status == "not_applicable" for status in statuses)
    failed = statuses.count("failed")
    not_verified = statuses.count("not_verified")
    blocked = sum(item.get("changeStatus") == "blocked" for item in issue_models)
    sync_gap = pipeline and any(
        not latest_run.get("finished") or latest_run.get("interrupted")
        or verification_status(issue, "pipeline") not in {"passed", "not_applicable"}
        or not any(issue["issueId"] in r.get("issueIds", []) and r.get("category") == "adaptTestCases"
                   for r in all_rows)
        for issue in issues if issue.get("changeStatus") == "modified"
    )
    conclusion = "failed" if (
        stopped
        or
        foundation["status"] != "passed" or failed or not_verified or blocked
        or (pipeline and not all_rows) or only_skipped or sync_gap
    ) else "passed"
    changed_files = sorted({
        path for issue in issue_models for path in issue.get("changedFiles", [])
    })
    counts = {
        "issues": len(issue_models),
        "modified": sum(item.get("changeStatus") == "modified" for item in issue_models),
        "notModified": sum(item.get("changeStatus") == "not_modified" for item in issue_models),
        "blocked": blocked,
        "plans": len(all_rows),
        "passed": statuses.count("passed"),
        "failed": failed,
        "notVerified": not_verified,
        "notApplicable": statuses.count("not_applicable"),
        "changedFiles": len(changed_files),
    }
    if stopped or blocked:
        verification_state = "blocked"
    elif foundation["status"] == "failed" or failed:
        verification_state = "failed"
    elif foundation["status"] != "passed" or not_verified or (pipeline and not all_rows) or only_skipped or sync_gap:
        verification_state = "incomplete"
    else:
        verification_state = "passed"
    only_multimodal_skipped_state = (
        verification_state == "incomplete"
        and foundation["status"] == "passed"
        and bool(not_verified)
        and all(
            row.get("reason") == "multimodal_declined_by_user"
            for row in all_rows if row.get("status") == "not_verified"
        )
    )
    total_batches = len(ledger["batches"])
    compact = (
        total_batches == 1
        and len(batch.get("pages", [])) <= 3
        and not failed and not not_verified and not blocked
        and not sync_gap
        and (not pipeline or bool(all_rows))
    )
    tier = "compact" if compact else "standard"
    return {
        "kind": "batch",
        "tier": tier,
        "task": ledger["task"],
        "decisions": ledger["decisions"],
        "batch": batch,
        "issues": issue_models,
        "rows": all_rows,
        "evidence": evidence,
        "runtimeGroups": ({"设备验证": {
            status: statuses.count(status)
            for status in ("passed", "failed", "not_verified", "not_applicable")
        }} if pipeline and all_rows else {} if pipeline else runtime_groups(all_rows, evidence)),
        "foundation": foundation,
        "conclusion": conclusion,
        "flowStatus": "stopped" if stopped else "completed",
        "verificationState": verification_state,
        "onlyMultimodalSkipped": only_multimodal_skipped_state,
        "counts": counts,
        "multimodal": pipeline_multimodal_state(issue_models, test_source) if pipeline
                      else multimodal_state(issue_models, evidence, om_root),
        "changedFiles": changed_files,
        "screenshots": pipeline_screenshots(latest_run, om_root) if pipeline else screenshots(evidence, om_root),
        "artifacts": artifact_paths(ledger, om_root, batch_id) + test_artifacts(test_sources, batch_id),
        "testSource": test_source,
        "testBackend": "pipeline" if pipeline else "builtin",
    }


def pipeline_screenshots(run: dict[str, Any], om_root: Path) -> list[dict[str, Any]]:
    """Embed the testing Skill's captures as an in-memory view, not legacy evidence."""
    result = []
    root = om_root.resolve()
    for row in run.get("effectiveResults", run.get("results", [])):
        for number, relative in enumerate(row.get("screenshots", [])):
            target = (root / relative).resolve()
            if not target.is_relative_to(root) or not target.is_file():
                continue
            mime = mimetypes.guess_type(target.name)[0]
            if mime not in IMAGE_MIMES:
                continue
            result.append({
                "evidenceId": f"TEST-{row.get('sourceRound', run.get('round', 1))}-{row['caseId']}-{number}",
                "fileKey": str(target), "round": row.get("sourceRound", run.get("round")),
                "links": [{"issueId": iid, "form": row.get("form", ""),
                           "checkId": row["caseId"]} for iid in row.get("issueIds", [])],
                "src": f"data:{mime};base64,{base64.b64encode(target.read_bytes()).decode('ascii')}",
                "reportHref": row.get("sourceReportHref", run.get("reportHref")),
            })
    return result


def pipeline_multimodal_state(issues: list[dict[str, Any]], source: dict[str, Any]) -> dict[str, Any]:
    """Track original Issue repairs from actual ADAPT items, never page-health failures."""
    histories: dict[str, list[dict[str, Any]]] = defaultdict(list)
    issue_map = {issue["issueId"]: issue for issue in issues}
    allowed = set(issue_map)
    runs = source.get("runs", [])
    current: dict[str, dict[tuple[str, str], str]] = defaultdict(dict)
    current_cases: dict[str, list[str]] = defaultdict(list)
    latest = runs[-1] if runs else {}
    for row in latest.get("effectiveResults", latest.get("results", [])):
        if row.get("category") not in {"ux-adapt", "adaptTestCases"}:
            continue
        for iid in allowed.intersection(row.get("issueIds", [])):
            current_cases[iid].append(row["status"])
            for item in row.get("items", []):
                current[iid][(row["caseId"], item["itemId"])] = item.get("status", "not_verified")
    recorded = False
    for run in runs:
        repair = run.get("repairSummary")
        repair = repair.strip() if isinstance(repair, str) else ""
        for row in run.get("results", []):
            if row.get("category") not in {"ux-adapt", "adaptTestCases"}:
                continue
            for iid in allowed.intersection(row.get("issueIds", [])):
                for item in row.get("items", []):
                    key = (row["caseId"], item["itemId"])
                    visual = (item.get("method") == "multimodal" or row.get("method") == "multimodal") \
                        and bool(row.get("screenshots"))
                    recorded = recorded or visual
                    status = item.get("status", "not_verified")
                    histories[iid].append({
                        "round": run.get("round"), "form": row.get("form", ""),
                        "checkId": f"{row['caseId']} / {item['itemId']}", "key": key,
                        "status": status, "reason": item.get("reason"),
                        "repairSummary": repair, "multimodal": visual,
                    })
    items = []
    for iid, history in sorted(histories.items()):
        failures = [entry for entry in history if entry["multimodal"] and entry["status"] == "failed"]
        if not failures:
            continue
        repaired: dict[tuple[str, str], bool] = {}
        failure_rounds: dict[tuple[str, str], int] = {}
        summaries = []
        for entry in history:
            key = entry["key"]
            if key in repaired and entry["status"] != "passed":
                repaired[key] = False
            if not entry["multimodal"]:
                continue
            if entry["status"] == "failed":
                repaired[key] = False
                failure_rounds[key] = entry["round"]
            if key in repaired and entry["repairSummary"] and entry["round"] > failure_rounds[key]:
                if entry["repairSummary"] not in summaries:
                    summaries.append(entry["repairSummary"])
                if entry["status"] == "passed":
                    repaired[key] = True
        latest = current_cases.get(iid, [])
        applicable = [status for status in latest if status != "not_applicable"]
        resolved = bool(applicable) and all(status == "passed" for status in applicable) and all(
            value and current[iid].get(key) == "passed" for key, value in repaired.items()
        )
        issue = issue_map[iid]
        if issue.get("testBackend") == "pipeline":
            resolved = resolved and bool(runs and runs[-1].get("finished")) \
                and not runs[-1].get("interrupted") \
                and verification_status(issue, "pipeline") == "passed"
        items.append({
            "issueId": iid, "resolved": resolved, "failures": failures,
            "repairSummary": "；".join(summaries), "history": history,
            "retestStatus": "passed" if resolved else "failed" if "failed" in latest else "not_verified",
        })
    detected = len(items) if recorded else None
    resolved = sum(item["resolved"] for item in items) if recorded else None
    return {
        "recorded": recorded, "issueTotal": len(issues),
        "modifiedTotal": sum(issue.get("changeStatus") == "modified" for issue in issues),
        "detected": detected, "resolved": resolved,
        "pending": detected - resolved if recorded else None, "items": items,
    }


def multimodal_state(
    issues: list[dict[str, Any]], evidence: list[dict[str, Any]], om_root: Path,
) -> dict[str, Any]:
    """按原 Issue 去重统计发现与重修，保留判定历史而不改写当前结果。"""
    issue_map = {issue["issueId"]: issue for issue in issues}
    modified_total = sum(issue.get("changeStatus") == "modified" for issue in issues)
    screenshot_keys: set[tuple[Any, str, str, str]] = set()
    for entry in evidence:
        if entry.get("type") != "screenshot" or not isinstance(entry.get("path"), str):
            continue
        path = (om_root / entry["path"]).resolve()
        if not path.is_file() or mimetypes.guess_type(path.name)[0] not in IMAGE_MIMES:
            continue
        for link in entry.get("links", []):
            if {"issueId", "form", "checkId"} <= set(link):
                screenshot_keys.add((entry.get("round"), link["issueId"], link["form"], link["checkId"]))

    histories: dict[str, list[dict[str, Any]]] = defaultdict(list)
    recorded = False
    # 补测可重新从 round 1 开始，必须保留 entries 的追加顺序。
    for entry in evidence:
        if entry.get("type") != "verification_result":
            continue
        data = entry["data"]
        for link in entry["links"]:
            issue_id = link["issueId"]
            if issue_id not in issue_map:
                continue
            visual = data.get("method") == "multimodal" and (
                entry["round"], issue_id, link["form"], link["checkId"]
            ) in screenshot_keys
            recorded = recorded or visual
            histories[issue_id].append({
                "evidenceId": entry["evidenceId"], "round": entry["round"],
                "form": link["form"], "checkId": link["checkId"],
                "status": data["status"], "reason": data["reason"],
                "repairSummary": data.get("repairSummary"), "multimodal": visual,
            })

    items: list[dict[str, Any]] = []
    for issue_id in sorted(histories):
        history = histories[issue_id]
        failures = [item for item in history if item["multimodal"] and item["status"] == "failed"]
        if not failures:
            continue
        # 每次再次失败都会使该检查项原有的修复成功记录失效。
        repaired: dict[tuple[str, str], bool] = {}
        summaries: list[str] = []
        for item in history:
            key = (item["form"], item["checkId"])
            if key in repaired and item["status"] != "passed":
                repaired[key] = False
            if not item["multimodal"]:
                continue
            if item["status"] == "failed":
                repaired[key] = False
            if key in repaired and item.get("repairSummary"):
                summary = item["repairSummary"].strip()
                if summary not in summaries:
                    summaries.append(summary)
                if item["status"] == "passed":
                    repaired[key] = True
        issue = issue_map[issue_id]
        rows = issue["planRows"]
        applicable = [row for row in rows if row["status"] != "not_applicable"]
        current = {(row["form"], row["checkId"]): row["status"] for row in rows}
        resolved = (
            issue.get("changeStatus") == "modified" and bool(applicable)
            and all(row["status"] == "passed" for row in applicable)
            and all(value and current.get(key) == "passed" for key, value in repaired.items())
        )
        retest_status = "passed" if resolved else (
            "failed" if any(row["status"] == "failed" for row in rows) else "not_verified"
        )
        items.append({
            "issueId": issue_id, "resolved": resolved, "failures": failures,
            "repairSummary": "；".join(summaries), "retestStatus": retest_status,
            "history": history,
        })
    detected = len(items) if recorded else None
    resolved_count = sum(item["resolved"] for item in items) if recorded else None
    return {
        "recorded": recorded, "issueTotal": len(issues), "modifiedTotal": modified_total,
        "detected": detected, "resolved": resolved_count,
        "pending": detected - resolved_count if recorded else None,
        "items": items,
    }


def summary_model(ledger: dict[str, Any], index: dict[str, Any], om_root: Path) -> dict[str, Any]:
    if any(batch.get("status") not in {"completed", "stopped"} for batch in ledger["batches"]):
        raise ReportError("仍有未结束批次，不能生成最终汇总报告")
    batches: list[dict[str, Any]] = []
    for batch in sorted(ledger["batches"], key=lambda item: item["batchId"]):
        batch_id = batch["batchId"]
        model = batch_model(ledger, index, om_root, batch_id)
        report_name = f"adaptation-report-{safe_batch_id(batch_id)}.html"
        report_path = om_root / report_name
        if not report_path.is_file():
            raise ReportError(f"最终汇总缺少批次报告: {report_name}")
        batches.append({
            "batch": batch,
            "conclusion": model["conclusion"],
            "flowStatus": model["flowStatus"],
            "verificationState": model["verificationState"],
            "onlyMultimodalSkipped": model["onlyMultimodalSkipped"],
            "foundation": model["foundation"],
            "runtimeGroups": model["runtimeGroups"],
            "counts": model["counts"],
            "multimodal": model["multimodal"],
            "report": report_name,
            "unresolved": unresolved_items(model),
            "testSource": model.get("testSource"),
            "testBackend": model.get("testBackend", "builtin"),
        })
    conclusion = "passed" if batches and all(
        item["conclusion"] == "passed" and item["batch"].get("status") == "completed"
        for item in batches
    ) else "failed"
    counts = {
        key: sum(item["counts"][key] for item in batches)
        for key in (
            "issues", "modified", "notModified", "blocked", "plans",
            "passed", "failed", "notVerified", "notApplicable",
        )
    }
    counts["changedFiles"] = len({
        path for issue in ledger["issues"] for path in issue.get("changedFiles", [])
    })
    states = {item["verificationState"] for item in batches}
    if "blocked" in states:
        verification_state = "blocked"
    elif "failed" in states:
        verification_state = "failed"
    elif "incomplete" in states:
        verification_state = "incomplete"
    else:
        verification_state = "passed"
    only_multimodal_skipped_state = (
        verification_state == "incomplete"
        and any(item["onlyMultimodalSkipped"] for item in batches)
        and all(
            item["verificationState"] == "passed" or item["onlyMultimodalSkipped"]
            for item in batches
        )
    )
    return {
        "kind": "summary",
        "tier": "full",
        "task": ledger["task"],
        "decisions": ledger["decisions"],
        "batches": batches,
        "conclusion": conclusion,
        "flowStatus": "completed",
        "verificationState": verification_state,
        "onlyMultimodalSkipped": only_multimodal_skipped_state,
        "counts": counts,
        "testBackend": "pipeline" if all(item["testBackend"] == "pipeline" for item in batches) else "builtin",
        "multimodal": summary_multimodal_state(batches),
        "runtimeGroups": merge_runtime_groups(batches),
        "artifacts": artifact_paths(ledger, om_root, None) + [
            item for b in batches for item in test_artifacts(
                {b["batch"]["batchId"]: b.get("testSource")}, b["batch"]["batchId"])],
    }


def test_artifacts(sources: dict, batch_id: str) -> list[dict[str, str]]:
    source = sources.get(batch_id) or {}
    return [{"name": f"{batch_id} 测试报告 · 第 {run['round']} 轮", "href": run["reportHref"]}
            for run in source.get("runs", []) if run.get("reportHref")]


def summary_multimodal_state(batches: list[dict[str, Any]]) -> dict[str, Any]:
    """仅聚合有记录的批次，不将未记录批次当作零缺陷。"""
    recorded = [item["multimodal"] for item in batches if item["multimodal"]["recorded"]]
    return {
        "recorded": bool(recorded),
        "issueTotal": sum(item["counts"]["issues"] for item in batches),
        "modifiedTotal": sum(item["counts"]["modified"] for item in batches),
        **{
            key: sum(item[key] for item in recorded) if recorded else None
            for key in ("detected", "resolved", "pending")
        },
        "recordedBatches": len(recorded), "totalBatches": len(batches),
        "unrecordedBatches": [
            item["batch"]["batchId"] for item in batches if not item["multimodal"]["recorded"]
        ],
    }


def screenshots(evidence: list[dict[str, Any]], om_root: Path) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for entry in evidence:
        if entry.get("type") != "screenshot" or not isinstance(entry.get("path"), str):
            continue
        target = (om_root / entry["path"]).resolve()
        mime = mimetypes.guess_type(target.name)[0] or ""
        if mime not in IMAGE_MIMES:
            raise ReportError(f"不支持的截图格式: {entry['path']}")
        encoded = base64.b64encode(target.read_bytes()).decode("ascii")
        result.append({
            "evidenceId": entry["evidenceId"],
            "fileKey": str(target),
            "round": entry.get("round"),
            "links": entry.get("links", []),
            "src": f"data:{mime};base64,{encoded}",
        })
    return result


def artifact_paths(
    ledger: dict[str, Any], om_root: Path, batch_id: str | None
) -> list[dict[str, str]]:
    candidates: list[tuple[str, Path]] = [
        ("任务账本", om_root / "decisions.json"),
        ("证据索引", om_root / "evidence" / "index.json"),
    ]
    if batch_id:
        candidates.append(("高保真设计", om_root / "output" / "html" / f"hifi-{batch_id}.html"))
    result: list[dict[str, str]] = []
    for name, path in candidates:
        if path.is_file():
            try:
                relative = path.resolve().relative_to(om_root.resolve())
            except ValueError as error:
                raise ReportError(f"相关产物路径越出 .onemulti: {path}") from error
            result.append({"name": name, "href": relative.as_posix()})
    return result


def unresolved_items(model: dict[str, Any]) -> list[dict[str, str]]:
    if model.get("testBackend") == "pipeline":
        return ([{"issueId": issue["issueId"],
                  "component": str(issue.get("component") or issue.get("page")),
                  "reason": str(issue.get("notChangedReason") or "问题阻塞")}
                 for issue in model["issues"] if issue.get("changeStatus") == "blocked"]
                + [{"issueId": "、".join(row.get("issueIds", [])),
                    "component": row.get("check") or row["caseId"],
                    "reason": human_reason(row.get("reason"))}
                   for row in model.get("rows", []) if row["status"] == "failed"])
    items: list[dict[str, str]] = []
    for issue in model["issues"]:
        statuses = {row["status"] for row in issue["planRows"]}
        if issue.get("changeStatus") == "blocked" or "failed" in statuses:
            reasons = sorted({
                human_reason(row.get("reason")) for row in issue["planRows"]
                if row["status"] == "failed" and row.get("reason")
            })
            items.append({
                "issueId": issue["issueId"],
                "component": str(issue.get("component") or issue.get("page")),
                "reason": "；".join(reasons) or str(issue.get("notChangedReason") or "仍有未闭环项"),
            })
    return items


def render(template: str, model: dict[str, Any]) -> str:
    validate_template(template)
    if model["kind"] == "batch":
        sections = render_batch(model)
        title = f"一多适配报告 · {batch_heading(model)}"
        eyebrow = f"{model['batch']['batchId']} · 批次报告"
    else:
        sections = render_summary(model)
        title = "一多适配汇总报告"
        eyebrow = "任务汇总"
    values = {
        "TITLE": esc(title),
        "EYEBROW": esc(eyebrow),
        "STATUS_CLASS": status_class(model["flowStatus"]),
        "STATUS_LABEL": esc(f"任务流程：{flow_label(model['flowStatus'])}"),
        "SUBTITLE": esc(subtitle(model)),
        "NAVIGATION": render_navigation(model),
        "METRICS": render_metrics(model),
        "CONTENT": sections,
    }
    html = template
    for key, value in values.items():
        html = html.replace("{{" + key + "}}", value)
    leftovers = re.findall(r"\{\{[A-Z_]+\}\}", html)
    if leftovers:
        raise ReportError(f"HTML 模板仍有未替换占位符: {sorted(set(leftovers))}")
    return html


def validate_template(template: str) -> None:
    required = {
        "TITLE", "EYEBROW", "STATUS_CLASS", "STATUS_LABEL", "SUBTITLE",
        "NAVIGATION", "METRICS", "CONTENT",
    }
    placeholders = set(re.findall(r"\{\{([A-Z_]+)\}\}", template))
    if placeholders != required:
        raise ReportError(
            f"HTML 模板占位符必须且只能为: {sorted(required)}；当前为 {sorted(placeholders)}"
        )
    if re.search(r"(?:https?:)?//", template, re.IGNORECASE):
        raise ReportError("HTML 模板不得引用外部网络资源")


def render_navigation(model: dict[str, Any]) -> str:
    if model["kind"] == "batch":
        sections = [
            ("结论", "#conclusion"),
            ("适配概述", "#overview"),
            ("本批修改", "#changes"),
            ("验证结果", "#validation"),
        ]
        if model["tier"] != "compact":
            sections.append(("构建与执行", "#execution"))
            if unresolved_items(model):
                sections.append(("未解决问题", "#unresolved"))
        sections.append(("相关产物", "#artifacts"))
        links = "".join(
            f'<a href="{href}">{esc(name)}</a>' for name, href in sections
        )
        return (
            f'<h2 class="side-nav-title">{esc(model["batch"]["batchId"])} · 报告导航</h2>'
            '<div class="side-nav-content"><div class="nav-group">'
            f'<div class="nav-list">{links}</div></div></div>'
        )

    section_links = "".join(
        f'<a href="{href}">{esc(name)}</a>'
        for name, href in (
            ("任务结论", "#conclusion"),
            ("任务总览", "#task-overview"),
            ("批次总览", "#batch-overview"),
            ("未完成批次", "#incomplete-batches"),
            ("范围与决策", "#decisions"),
            ("相关产物", "#artifacts"),
        )
        if href != "#incomplete-batches" or render_incomplete_batches(model["batches"])
    )
    batch_links = "".join(
        '<a class="nav-batch" '
        f'href="{esc(item["report"])}"><span>{esc(item["batch"]["batchId"])}</span>'
        f'<small>{esc(verification_label(item["verificationState"], item))}</small></a>'
        for item in model["batches"]
    )
    return (
        '<h2 class="side-nav-title">汇总报告导航</h2><div class="side-nav-content">'
        '<div class="nav-group"><div class="nav-group-label">本页</div>'
        f'<div class="nav-list">{section_links}</div></div>'
        '<div class="nav-group"><div class="nav-group-label">批次报告</div>'
        f'<div class="nav-list">{batch_links}</div></div></div>'
    )


def batch_heading(model: dict[str, Any]) -> str:
    names: list[str] = []
    for page in model["batch"].get("pages", []):
        name = Path(str(page)).stem
        if name not in names:
            names.append(name)
    heading = "、".join(names[:3])
    if len(names) > 3:
        heading += f" 等 {len(names)} 页"
    return heading or model["batch"]["batchId"]


def subtitle(model: dict[str, Any]) -> str:
    forms = " / ".join(model["task"].get("targetForms", [])) or "未指定形态"
    if model["kind"] == "batch":
        return f"{model['task']['taskId']} · {model['batch']['batchId']} · {forms}"
    return f"{model['task']['taskId']} · {len(model['batches'])} 个批次 · {forms}"


def flow_label(status: str) -> str:
    return "已停止" if status == "stopped" else "已完成"


def only_multimodal_skipped(model: dict[str, Any]) -> bool:
    """基础检查通过，且未验证项全部来自用户跳过多模态验证。"""
    if "onlyMultimodalSkipped" in model:
        return bool(model["onlyMultimodalSkipped"])
    rows = model.get("rows", [])
    pending = [row for row in rows if row.get("status") == "not_verified"]
    return (
        model.get("verificationState") == "incomplete"
        and model.get("foundation", {}).get("status") == "passed"
        and bool(pending)
        and all(row.get("reason") == "multimodal_declined_by_user" for row in pending)
    )


def verification_label(state: str, model: dict[str, Any] | None = None) -> str:
    if model is not None and only_multimodal_skipped(model):
        return "基础验证通过"
    return {
        "passed": "验证通过",
        "incomplete": "验证未完成",
        "failed": "验证未通过",
        "blocked": "存在阻塞",
    }.get(state, state)


def verification_class(model: dict[str, Any]) -> str:
    if only_multimodal_skipped(model):
        return "passed"
    return status_class(model["verificationState"])


def render_metrics(model: dict[str, Any]) -> str:
    counts = model["counts"]
    if model["kind"] == "batch":
        targets = ("#changes", "#changes", "#validation", "#validation", "#changes")
    else:
        targets = ("#batch-overview",) * 5
    items = (
        ("问题", counts["issues"]),
        ("已修改", counts["modified"]),
        ("测试用例" if model.get("testBackend") == "pipeline" else "验证项", counts["plans"]),
        ("未验证", counts["notVerified"]),
        ("修改文件", counts["changedFiles"]),
    )
    metrics = "".join(
        f'<a class="metric" href="{target}"><strong>{value}</strong><span>{esc(name)}</span></a>'
        for (name, value), target in zip(items, targets)
    )
    state = model["multimodal"]
    detail_target = "#validation" if model["kind"] == "batch" else "#batch-overview"
    if state["detected"]:
        detail_target = "#multimodal-testing"
    note = "按原 Issue 去重，仅统计已登记截图的多模态判定；未验证项不计为通过。"
    if model["kind"] == "summary":
        note += f'统计覆盖 {state["recordedBatches"]} / {state["totalBatches"]} 个批次。'
        if state["unrecordedBatches"]:
            note += f'未记录批次：{"、".join(state["unrecordedBatches"])}。'
    values = [("多模态问题发现", state["detected"] if state["recorded"] else 0)]
    if state["detected"]:
        values.extend((("再次修改后解决", state["resolved"]), ("待闭环", state["pending"])))
    return metrics + "".join(
        f'<a class="metric" href="{detail_target}" title="{esc(note)}">'
        f'<strong>{value}</strong><span>{esc(name)}</span></a>'
        for name, value in values
    )


def conclusion_text(model: dict[str, Any]) -> str:
    counts = model["counts"]
    if model.get("testBackend") == "pipeline":
        if not model.get("rows"):
            return "本批流程已完成，测试报告缺失或尚未完成，未形成用例结论。"
        if counts["plans"] == counts["notApplicable"]:
            return "本批流程已完成，全部测试用例均已跳过，尚无实际测试结论。"
        if model["verificationState"] == "passed":
            return "本批流程已完成，基础检查及全部适用测试用例均已通过。"
    if model["verificationState"] == "passed":
        return "本批流程已完成，基础构建和全部适用验证项均已通过。"
    if model["verificationState"] == "blocked":
        if model["flowStatus"] == "stopped":
            return "本批流程已停止，报告保留已完成内容和未闭环项。"
        return f"本批流程已结束，但仍有 {counts['blocked']} 个问题被阻塞。"
    if model.get("foundation", {}).get("status") == "failed":
        return "本批流程已完成，但基础构建或静态检查存在失败。"
    if counts["failed"]:
        return f"本批流程已完成，基础构建通过，但仍有 {counts['failed']} 项验证失败。"
    if counts["notVerified"]:
        if only_multimodal_skipped(model):
            return "已登记的基础检查通过；未进行多模态验证（用户跳过）。"
        foundation = "基础构建通过，" if model.get("foundation", {}).get("status") == "passed" else ""
        return f"本批流程已完成，{foundation}仍有 {counts['notVerified']} 项运行或视觉检查未验证。"
    return "本批流程已完成，但验证信息仍不完整。"


def render_decisions(items: list[dict[str, Any]]) -> str:
    """只展示已记录的范围说明，不从问题来源或施工状态推断范围外问题。"""
    return "".join(
        f'<li><code>{esc(item.get("decisionId"))}</code><span>{esc(item.get("summary"))}</span></li>'
        for item in items
    )


def render_batch(model: dict[str, Any]) -> str:
    batch = model["batch"]
    decisions = (
        '<details><summary>范围说明与决策</summary><ul class="status-list decision-list">'
        f'{render_decisions(model["decisions"])}</ul></details>'
        if model["decisions"] else ""
    )
    overview = (
        '<section class="section" id="overview"><h2>适配概述</h2>'
        f'<p><strong>范围：</strong>{esc("；".join(batch.get("pages", [])))}</p>'
        f'<p><strong>公共依赖：</strong>{esc("；".join(batch.get("dependencies", [])) or "无")}</p>'
        f'<p><strong>风险：</strong>{esc(batch.get("risk", "unknown"))}</p>'
        f'{decisions}'
        '</section>'
    )
    conclusion = (
        f'<section class="conclusion {status_class(model["flowStatus"])}" id="conclusion">'
        '<div class="flow-result"><span>任务流程</span>'
        f'<strong>{esc(flow_label(model["flowStatus"]))}</strong></div>'
        '<div class="verification-result"><span>验证状态</span>'
        f'<span class="badge {verification_class(model)}">'
        f'{esc(verification_label(model["verificationState"], model))}</span>'
        f'<p>{esc(conclusion_text(model))}</p>{render_runtime_groups(model)}</div></section>'
    )
    rendered_screenshots: dict[str, str] = {}
    issues = '<section class="section" id="changes"><h2>本批修改内容</h2>' + "".join(
        render_issue(issue, model["screenshots"], rendered_screenshots) for issue in model["issues"]
    ) + '</section>'
    validation = render_validation(model) + render_test_source(model.get("testSource"))
    execution = render_execution(model)
    unresolved = render_unresolved(model)
    artifacts = render_artifacts(model["artifacts"])
    if model["tier"] == "compact":
        return conclusion + overview + issues + validation + artifacts
    return conclusion + overview + issues + validation + execution + unresolved + artifacts


def render_issue(
    issue: dict[str, Any], all_screenshots: list[dict[str, Any]],
    rendered_screenshots: dict[str, str],
) -> str:
    rows = issue["planRows"]
    counts = defaultdict(int)
    for row in rows:
        counts[row["status"]] += 1
    files = "".join(f"<code>{esc(path)}</code>" for path in issue.get("changedFiles", []))
    screenshots_for_issue = [
        item for item in all_screenshots
        if any(link.get("issueId") == issue["issueId"] for link in item["links"])
    ]
    gallery = render_gallery(screenshots_for_issue, issue, rendered_screenshots)
    return (
        f'<article class="issue-card" id="issue-{esc(issue["issueId"])}">'
        '<header>'
        f'<div><span class="issue-id">{esc(issue["issueId"])}</span>'
        f'<h3>{esc(issue.get("component") or issue.get("page"))}</h3></div>'
        f'<span class="badge neutral">{esc(label(issue.get("changeStatus", "pending")))}</span>'
        '</header>'
        '<div class="compare-text">'
        '<div class="before"><h4>修改前</h4>'
        f'<p>{esc(issue.get("problem"))}</p><p class="muted">根因：{esc(issue.get("rootCause"))}</p></div>'
        '<div class="after"><h4>修改后</h4>'
        f'<p>{esc(issue.get("changeSummary") or issue.get("notChangedReason"))}</p>'
        f'<div class="file-list">{files or "<span class=\"muted\">无实际修改文件</span>"}</div></div>'
        '</div>'
        '<div class="issue-result">'
        f'{"关联测试" if issue.get("testBackend") == "pipeline" else "验证结果"}：'
        f'{counts["passed"]} 通过 / {counts["failed"]} 失败 / '
        f'{counts["not_verified"]} 未验证 / {counts["not_applicable"]} 跳过'
        '</div>'
        '<details><summary>查看已确认方案</summary>'
        f'<p>{esc(issue.get("proposal"))}</p></details>'
        f'{gallery}</article>'
    )


def render_multimodal(model: dict[str, Any]) -> str:
    if model["kind"] == "summary":
        return render_summary_multimodal(model)
    state = model.get("multimodal", {})
    if not state.get("recorded") or not state["detected"]:
        return ""
    rows: list[str] = []
    histories: list[str] = []
    for item in state["items"]:
        issue_id = esc(item["issueId"])
        first = item["failures"][0]
        discovery = f'第 {first["round"]} 轮：{human_reason(first["reason"])}'
        if item["resolved"]:
            retest = "已解决"
        elif item["retestStatus"] == "failed":
            retest = "重测仍有失败"
        else:
            retest = "尚未满足修复闭环条件"
        rows.append(
            f'<tr><td><a href="#issue-{issue_id}">{issue_id}</a></td>'
            f'<td>{esc(discovery)}</td><td>{esc(item["repairSummary"] or "未记录实际代码修复")}</td>'
            f'<td><span class="badge {status_class(item["retestStatus"])}">{esc(retest)}</span></td></tr>'
        )
        history_rows = "".join(
            f'<tr><td>{position}</td><td>第 {record["round"]} 轮</td>'
            f'<td>{esc(record["form"])} · {esc(record["checkId"])}</td>'
            f'<td>{"多模态" if record["multimodal"] else "其他或证据不足"}</td>'
            f'<td>{esc(label(record["status"]))}</td>'
            f'<td>{esc(human_reason(record["reason"]))}</td>'
            f'<td>{esc(record["repairSummary"] or "—")}</td></tr>'
            for position, record in enumerate(item["history"], 1)
        )
        histories.append(
            f'<details><summary>{issue_id} · 查看全部判定记录（{len(item["history"])} 条）</summary>'
            '<div class="table-wrap"><table><thead><tr><th>顺序</th><th>轮次</th>'
            '<th>形态 / 检查项</th><th>方式</th><th>结果</th><th>原因</th><th>本次重测前修复</th>'
            f'</tr></thead><tbody>{history_rows}</tbody></table></div></details>'
        )
    return (
        '<details id="multimodal-testing" open><summary>多模态修复明细</summary>'
        '<div class="table-wrap"><table><thead><tr><th>原 Issue</th>'
        '<th>首次发现轮次 / 原因</th><th>再次修改摘要</th><th>重测结果</th></tr></thead>'
        f'<tbody>{"".join(rows)}</tbody></table></div>{"".join(histories)}</details>'
    )


def render_summary_multimodal(model: dict[str, Any]) -> str:
    state = model["multimodal"]
    if not state["recorded"] or not state["detected"]:
        return ""
    scope = (
        f'<p class="muted">按原 Issue 去重，仅统计有记录的 {state["recordedBatches"]}'
        f' / {state["totalBatches"]} 个批次；未记录不等于没有问题。'
    )
    if state["unrecordedBatches"]:
        scope += f'暂无数据的批次：{esc("、".join(state["unrecordedBatches"]))}。'
    scope += '</p>'
    rows: list[str] = []
    for item in model["batches"]:
        batch_state = item["multimodal"]
        values = (
            [str(batch_state[key]) for key in ("detected", "resolved", "pending")]
            if batch_state["recorded"] else ["0", "—", "—"]
        )
        rows.append(
            f'<tr><td><a href="{esc(item["report"])}">{esc(item["batch"]["batchId"])}</a></td>'
            f'<td>{batch_state["issueTotal"]}</td>'
            + "".join(f'<td>{esc(value)}</td>' for value in values) + '</tr>'
        )
    return (
        '<details id="multimodal-testing" open><summary>多模态修复明细</summary>'
        + scope + '<div class="table-wrap"><table><thead><tr>'
        '<th>批次报告</th><th>问题总数</th><th>多模态问题发现</th><th>再次修改后解决</th><th>待闭环</th>'
        f'</tr></thead><tbody>{"".join(rows)}</tbody></table></div></details>'
    )


def select_issue_screenshots(
    items: list[dict[str, Any]], issue: dict[str, Any],
) -> list[dict[str, Any]]:
    """精选不改变验证覆盖：失败优先，其次不同形态；每个计划键取追加顺序最新图。"""
    candidates = []
    for row in issue["planRows"]:
        latest = next((item for item in reversed(items) if any(
            link.get("issueId") == issue["issueId"]
            and link.get("form") == row["form"] and link.get("checkId") == row["checkId"]
            for link in item["links"]
        )), None)
        if latest:
            candidates.append((row, latest))
    selected: list[dict[str, Any]] = []
    selected_files: set[str] = set()
    selected_forms: set[str] = set()

    def add(row: dict[str, Any], item: dict[str, Any]) -> None:
        if len(selected) < 2 and item["fileKey"] not in selected_files:
            selected.append(item)
            selected_files.add(item["fileKey"])
            selected_forms.add(row["form"])

    for row, item in candidates:
        if row["status"] == "failed":
            add(row, item)
    for row, item in candidates:
        if row["form"] not in selected_forms:
            add(row, item)
    for row, item in candidates:
        add(row, item)
    return selected


def render_gallery(
    items: list[dict[str, Any]], issue: dict[str, Any], rendered_screenshots: dict[str, str],
) -> str:
    selected = select_issue_screenshots(items, issue)
    if not selected:
        return ""
    cards = []
    for item in selected:
        key = item["fileKey"]
        if key in rendered_screenshots:
            cards.append(
                f'<p><a href="#screenshot-{esc(rendered_screenshots[key])}">'
                f'查看共用截图 {esc(item["evidenceId"])}</a></p>'
            )
            continue
        rendered_screenshots[key] = item["evidenceId"]
        cards.append(
            f'<figure id="screenshot-{esc(item["evidenceId"])}"><img loading="lazy" '
            f'src="{item["src"]}" alt="{esc(item["evidenceId"])}">'
            f'<figcaption>{esc(item["evidenceId"])} · {esc(screenshot_check(item, issue["issueId"]))}'
            f' · round {esc(item.get("round"))}</figcaption></figure>'
        )
    total = len({item["fileKey"] for item in items})
    return (
        f'<details class="gallery"><summary>验证截图（精选 {len(selected)} / 共 {total} 张）</summary>'
        f'<div>{"".join(cards)}</div><p class="muted">仅展示代表截图，不代表全部验证覆盖；'
        + (f'<a href="{esc(next((item.get("reportHref") for item in items if item.get("reportHref")), "#validation"))}">'
           '其他截图见原始测试报告</a>。' if issue.get("testBackend") == "pipeline"
           else '<a href="evidence/index.json">其他截图见证据索引</a>。')
        + '</p></details>'
    )


def screenshot_check(item: dict[str, Any], issue_id: str) -> str:
    keys = sorted({
        f'{link["form"]} · {link["checkId"]}'
        for link in item.get("links", [])
        if isinstance(link, dict)
        and link.get("issueId") == issue_id
        and isinstance(link.get("form"), str)
        and isinstance(link.get("checkId"), str)
    })
    return " / ".join(keys) or issue_id


def render_pipeline_validation(model: dict[str, Any]) -> str:
    """Show every actual case and its original item verdicts, including health and instances."""
    body = []
    verdict_labels = {"pass": "通过", "fail": "失败", "skip": "跳过"}
    categories = {"ux-adapt": "适配验证", "adaptTestCases": "适配验证",
                  "ux-health": "健康检查", "uxHealthTestCases": "健康检查"}
    for row in model["rows"]:
        item_rows = []
        for item in row.get("items", []):
            audit = item.get("auditWarning")
            note = human_reason(item.get("reason"))
            if audit:
                note += f"；审计提示：{audit}"
            item_rows.append(
                f'<tr><td><code>{esc(item["itemId"])}</code></td>'
                f'<td>{esc(verdict_labels.get(item.get("verdict"), label(item.get("status", "not_verified"))))}</td>'
                f'<td>{esc(label(item.get("status", "not_verified")))}</td>'
                f'<td>{esc(note)}</td></tr>'
            )
        details = (
            f'<details><summary>查看检测项（{len(item_rows)} 项）</summary>'
            '<div class="table-wrap"><table class="pipeline-test-exmple"><thead><tr><th>检测项</th><th>原始结果</th><th>有效状态</th><th>原因 / 审计</th>'
            f'</tr></thead><tbody>{"".join(item_rows)}</tbody></table></div></details>'
        ) if item_rows else ""
        instance = (f'<br><small>基本用例：{esc(row["instanceOf"])}</small>'
                    if row.get("instanceOf") else "")
        if row.get("carriedForward"):
            instance += f'<br><small>沿用第 {esc(row["sourceRound"])} 轮，未在本轮重测；来源：{esc(row["sourceRun"])}</small>'
        links = "、".join(row.get("issueIds", [])) or "—"
        body.append(
            '<tr>'
            f'<td><code>{esc(row["caseId"])}</code>{instance}</td>'
            f'<td>{esc(categories.get(row.get("category"), row.get("category", "测试")))}</td>'
            f'<td>{esc(links)}</td><td>{esc(row.get("form", ""))}</td>'
            f'<td>{esc(row.get("check", row["caseId"]))}{details}</td>'
            f'<td><span class="badge {status_class(row["status"])}">{esc(label(row["status"]))}</span></td>'
            f'<td>{esc(human_reason(row.get("reason")))}</td></tr>'
        )
    empty = '<p>尚无可读取的测试用例结果，请查看测试来源说明。</p>'
    table = (
        '<div class="table-wrap"><table class="pipeline-result"><thead><tr><th>测试用例 / 实例</th><th>类别</th>'
        '<th>关联 Issue</th><th>设备类型</th><th>测试内容</th><th>结果</th><th>原因</th>'
        f'</tr></thead><tbody>{"".join(body)}</tbody></table></div>'
    ) if body else empty
    return ('<section class="section" id="validation"><h2>测试结果</h2>'
            + table + render_multimodal(model) + '</section>')


def render_validation(model: dict[str, Any]) -> str:
    if model.get("testBackend") == "pipeline":
        return render_pipeline_validation(model)
    show_evidence = any(row["evidenceIds"] for row in model["rows"])
    body = "".join(
        '<tr>'
        f'<td><code>{esc(row["issueId"])}</code></td><td>{esc(row["form"])}</td>'
        f'<td>{esc(row["check"])}</td>'
        f'<td><span class="badge {status_class(row["status"])}">{esc(label(row["status"]))}</span></td>'
        f'<td>{esc(human_reason(row.get("reason")))}</td>'
        + (f'<td>{esc(", ".join(row["evidenceIds"]))}</td>' if show_evidence else "")
        + '</tr>'
        for row in model["rows"]
    )
    evidence_heading = "<th>证据</th>" if show_evidence else ""
    return (
        '<section class="section" id="validation"><h2>验证结果矩阵</h2><div class="table-wrap"><table>'
        '<thead><tr><th>Issue</th><th>形态</th><th>检查内容</th><th>结果</th><th>原因</th>'
        f'{evidence_heading}</tr></thead>'
        f'<tbody>{body}</tbody></table></div>{render_multimodal(model)}</section>'
    )


def execution_result(status: str) -> str:
    return {
        "passed": "通过",
        "failed": "未通过",
        "not_verified": "未执行",
        "not_recorded": "未登记",
        "partial": "部分完成",
        "not_applicable": "跳过",
    }.get(status, status)


def runtime_groups(rows: list[dict[str, Any]], evidence: list[dict[str, Any]]) -> dict[str, dict[str, int]]:
    """Group only explicitly linked execution environments; form/checkId are not classifiers."""
    if rows and all(row["status"] == "not_verified" and row.get("reason") == "multimodal_declined_by_user"
                    for row in rows):
        return {"运行态验证": {"passed": 0, "failed": 0, "not_verified": len(rows), "not_applicable": 0}}
    phases = {
        "browser_regression": "浏览器检查", "browser_preparation": "浏览器检查",
        "device_verification": "设备验证", "device_preparation": "设备验证",
    }
    environments: dict[tuple, set[str]] = defaultdict(set)
    for entry in evidence:
        name = phases.get(entry.get("data", {}).get("phase")) if entry.get("type") == "command" else None
        if name:
            for link in entry.get("links", []):
                if all(field in link for field in ("issueId", "form", "checkId")):
                    environments[(link["issueId"], link["form"], link["checkId"])].add(name)
    if not environments:
        return {}
    groups: dict[str, dict[str, int]] = {}
    for row in rows:
        names = environments.get((row["issueId"], row["form"], row["checkId"]), set())
        name = next(iter(names)) if len(names) == 1 else "其他运行检查"
        group = groups.setdefault(name, {status: 0 for status in ("passed", "failed", "not_verified", "not_applicable")})
        group[row["status"]] += 1
    return groups


def merge_runtime_groups(batches: list[dict[str, Any]]) -> dict[str, dict[str, int]]:
    if not any(item["runtimeGroups"] for item in batches):
        return {}
    groups: dict[str, dict[str, int]] = {}
    for item in batches:
        source = item["runtimeGroups"] or {"其他运行检查": {
            status: item["counts"][key] for status, key in (
                ("passed", "passed"), ("failed", "failed"),
                ("not_verified", "notVerified"), ("not_applicable", "notApplicable"),
            )
        }}
        for name, values in source.items():
            group = groups.setdefault(name, {status: 0 for status in values})
            for status, value in values.items():
                group[status] += value
    return groups


def runtime_group_text(values: dict[str, int], device_skips: int = 0) -> str:
    parts = []
    for status, count in values.items():
        if not count:
            continue
        text = f"{count} 项{label(status)}"
        if status == "not_applicable" and device_skips:
            text += "（缺少匹配设备）" if device_skips == count else f"（其中 {device_skips} 项缺少匹配设备）"
        parts.append(text)
    return "，".join(parts)


def render_runtime_groups(model: dict[str, Any]) -> str:
    groups = model.get("runtimeGroups", {})
    sources = model.get("batches", [model])
    device_skips = sum(
        row.get("status") == "not_applicable" and row.get("executionStatus") == "not_executed_gated"
        for item in sources for run in (item.get("testSource") or {}).get("runs", [])[-1:]
        for row in run.get("results", [])
    )
    text = "；".join(f"{name}：{runtime_group_text(groups[name], device_skips if name == '设备验证' else 0)}"
                    for name in ("浏览器检查", "设备验证", "其他运行检查", "运行态验证") if name in groups)
    return f'<p>{esc(text)}</p>' if text else ""


def runtime_execution_summary(model: dict[str, Any]) -> tuple[str, str]:
    counts = model["counts"]
    if model.get("testBackend") == "pipeline" and not model.get("rows"):
        return "not_verified", "尚未读取到完整的测试用例结果"
    if counts["failed"]:
        return "failed", f'{counts["failed"]} 项运行或视觉检查失败'
    if counts["notVerified"]:
        reasons = sorted({
            human_reason(row.get("reason"))
            for row in model["rows"] if row.get("status") == "not_verified"
        } - {"—"})
        note = "；".join(reasons) or f'{counts["notVerified"]} 项检查缺少运行证据'
        if counts["passed"]:
            return "partial", f'{counts["passed"]} 项通过，{counts["notVerified"]} 项未验证；{note}'
        return "not_verified", note
    if counts["plans"] == counts["notApplicable"]:
        return "not_applicable", "本批运行态检查均已跳过，具体原因见验证矩阵"
    return "passed", f'{counts["passed"]} 项适用检查均已通过'


def render_execution(model: dict[str, Any]) -> str:
    foundation = model["foundation"]["status"]
    if model["foundation"].get("framework"):
        build = model["foundation"]["buildStatus"]
        check = model["foundation"]["checkStatus"]
        # 只展示当前轮同一命令的最终记录，保留已有原因，不展开原始历史。
        foundation_rows = []
        for entry in model["foundation"]["commands"]:
            data = entry["data"]
            if data["phase"] == "step3_foundation":
                foundation_rows.append(("宿主基础检查", (
                    "passed" if data["exitCode"] == 0 else "failed",
                    human_reason(data.get("reason")) if data["exitCode"] else "检查通过",
                )))
                continue
            argv = data.get("argv", [])
            name = "L1 构建" if data["phase"] == "framework_build" else "L2 静态检查"
            if data["phase"] == "framework_check" and "test" in argv[1:3]:
                name = "基础测试"
            limit = 2 if argv and Path(argv[0]).name.startswith("python") else 3
            command = " ".join(Path(value).name for value in argv[:limit])
            cwd = data.get("cwd", ".")
            note = human_reason(data.get("reason")) if data["exitCode"] else "检查通过"
            if cwd not in {".", "./"}:
                note = f"{cwd}：{note}"
            foundation_rows.append((f"{name} · {command}", (
                "passed" if data["exitCode"] == 0 else "failed", note,
            )))
        for name, status, note in (
            ("L1 框架构建", build, "本轮缺少框架构建记录"),
            ("L2 静态检查", check, "本轮无静态检查记录，不宣称通过或不适用"),
        ):
            if status == "not_verified":
                foundation_rows.append((name, ("not_recorded", note)))
    elif foundation == "passed":
        checked = "--check-script" in model["foundation"]["commands"][-1]["data"].get("argv", [])
        foundation_rows = (
            ("L1 构建", ("passed", "最终构建成功")),
            ("L2 静态检查", ("passed", "静态检查无阻断问题") if checked
             else ("not_recorded", "基础摘要未登记静态检查命令")),
        )
    elif foundation == "failed":
        foundation_rows = ((
            "L1/L2 基础检查",
            ("failed", human_reason(model["foundation"]["commands"][-1]["data"].get("reason"))
             if model["foundation"]["commands"][-1]["data"].get("reason")
             else "构建或静态检查至少一项未通过"),
        ),)
    else:
        foundation_rows = ((
            "L1/L2 基础检查",
            ("not_verified", "本轮缺少框架构建记录" if model["foundation"].get("framework")
             else "没有基础检查记录"),
        ),)
    runtime_rows = []
    for name in ("浏览器检查", "设备验证", "其他运行检查", "运行态验证"):
        values = model.get("runtimeGroups", {}).get(name)
        if values is None:
            continue
        status = ("failed" if values["failed"] else "partial" if values["not_verified"] and values["passed"]
                  else "not_verified" if values["not_verified"] else "passed" if values["passed"] else "not_applicable")
        runtime_rows.append((name, (status, runtime_group_text(values))))
    if not runtime_rows:
        runtime_rows = [("运行态验证", runtime_execution_summary(model))]
    summary_rows = "".join(
        '<tr>'
        f'<td>{esc(name)}</td>'
        f'<td><span class="badge {status_class(status)}">{esc(execution_result(status))}</span></td>'
        f'<td>{esc(note)}</td></tr>'
        for name, (status, note) in (*foundation_rows, *runtime_rows)
    )
    return (
        '<section class="section" id="execution"><h2>构建与执行记录</h2><div class="table-wrap"><table>'
        '<thead><tr><th>检查</th><th>最终结果</th><th>说明</th></tr></thead>'
        f'<tbody>{summary_rows}</tbody></table></div></section>'
    )


def render_unresolved(model: dict[str, Any]) -> str:
    items = unresolved_items(model)
    if not items:
        return ""
    body = "".join(
        f'<li><strong>{esc(item["component"])}</strong><span>{esc(item["reason"])}</span></li>'
        for item in items
    )
    return f'<section class="section" id="unresolved"><h2>未解决问题</h2><ul class="status-list two-column">{body}</ul></section>'


def render_artifacts(items: list[dict[str, str]]) -> str:
    links = "".join(
        f'<a href="{esc(item["href"])}">{esc(item["name"])}</a>' for item in items
    )
    return f'<section class="section" id="artifacts"><h2>相关产物</h2><div class="artifact-list">{links}</div></section>'


def render_test_source(source: dict | None) -> str:
    if not source:
        return ""
    if source["backend"] == "builtin":
        return '<p class="muted">测试方式：Workflow 原有多模态测试</p>'
    runs = source.get("runs", [])
    latest = runs[-1] if runs else {}
    rows = latest.get("results", [])
    cases = {status: sum(row["status"] == status for row in rows)
             for status in ("passed", "failed", "not_verified", "not_applicable")}
    item_counts = latest.get("itemCounts")
    if not isinstance(item_counts, dict):
        item_counts = dict.fromkeys(("passed", "failed", "notVerified", "notApplicable"), 0)
        for row in rows:
            for item in row.get("items", []):
                metric = {"not_verified": "notVerified", "not_applicable": "notApplicable"}.get(
                    item.get("status"), item.get("status", "notVerified"))
                item_counts[metric] = item_counts.get(metric, 0) + 1
    audits = []
    for row in rows:
        for item in row.get("items", []):
            if item.get("auditWarning"):
                audits.append(f'{row["caseId"]} / {item["itemId"]}：{item["auditWarning"]}')
    warnings = "".join(f'<li>{esc(w)}</li>' for w in dict.fromkeys([
        *latest.get("warnings", []), *latest.get("sourceNotes", []), *audits]))
    total_items = sum(item_counts.get(key, 0) for key in ("passed", "failed", "notVerified", "notApplicable"))
    item_note = (f'<p>检测项有效状态：{total_items} 项，{item_counts.get("passed", 0)} 通过 / '
                 f'{item_counts.get("failed", 0)} 失败 / {item_counts.get("notApplicable", 0)} 跳过 / '
                 f'{item_counts.get("notVerified", 0)} 未验证；审计提示 {len(audits)} 项。</p>')
    return ('<details><summary>测试来源：multi-form-test-pipeline</summary>'
            f'<p>全部测试用例：{len(rows)} 个，{cases["passed"]} 通过 / {cases["failed"]} 失败 / '
            f'{cases["not_verified"]} 未验证 / {cases["not_applicable"]} 跳过。</p>'
            + item_note
            + (f'<ul>{warnings}</ul>' if warnings else '') + '</details>')


def render_summary(model: dict[str, Any]) -> str:
    conclusion = (
        f'<section class="conclusion {status_class(model["flowStatus"])}" id="conclusion">'
        '<div class="flow-result"><span>任务流程</span>'
        f'<strong>{esc(flow_label(model["flowStatus"]))}</strong></div>'
        '<div class="verification-result"><span>总体验证状态</span>'
        f'<span class="badge {verification_class(model)}">'
        f'{esc(verification_label(model["verificationState"], model))}</span>'
        f'<p>{esc(summary_verification_text(model))}</p>{render_runtime_groups(model)}</div></section>'
    )
    cards = "".join(render_batch_card(item) for item in model["batches"])
    decisions = render_decisions(model["decisions"])
    task = model["task"]
    task_overview = (
        '<section class="section" id="task-overview"><h2>任务总览</h2>'
        f'<p><strong>适配范围：</strong>{esc("；".join(task.get("scope", [])) or "未记录")}</p>'
        f'<p><strong>目标形态：</strong>{esc(" / ".join(task.get("targetForms", [])) or "未指定")}</p>'
        f'<p><strong>任务状态：</strong>{esc(label(task.get("status", "planning")))}</p>'
        f'<p><strong>批次数量：</strong>{len(model["batches"])}</p></section>'
    )
    return (
        conclusion
        + task_overview
        + f'<section class="section" id="batch-overview"><h2>批次总览</h2><div class="batch-grid">{cards}</div>{render_multimodal(model)}</section>'
        + render_incomplete_batches(model["batches"])
        + f'<section class="section" id="decisions"><h2>范围说明与决策</h2><ul class="status-list decision-list">{decisions or "<li>无结构决策</li>"}</ul></section>'
        + render_artifacts(model["artifacts"])
    )


def render_batch_card(item: dict[str, Any]) -> str:
    batch = item["batch"]
    counts = item["counts"]
    unresolved = len(item["unresolved"])
    return (
        f'<article class="batch-card" id="batch-{esc(safe_batch_id(batch["batchId"]))}">'
        f'<header><h3>{esc(batch["batchId"])}</h3><span class="badge {verification_class(item)}">{esc(verification_label(item["verificationState"], item))}</span></header>'
        f'<p>任务流程：{esc(flow_label(item["flowStatus"]))}</p>'
        f'<p>{counts["issues"]} 个问题 · {counts["modified"]} 个已修改 · {counts["plans"]} '
        f'{"个测试用例" if item.get("testBackend") == "pipeline" else "项验证"}</p>'
        f'<p>{counts["passed"]} 通过 · {counts["failed"]} 失败 · {counts["notVerified"]} 未验证 · {unresolved} 个未闭环</p>'
        f'{render_runtime_groups(item)}'
        f'{render_test_source(item.get("testSource"))}'
        f'<a class="primary-link" href="{esc(item["report"])}">打开批次报告</a>'
        '</article>'
    )


def summary_verification_text(model: dict[str, Any]) -> str:
    counts = model["counts"]
    state = model["verificationState"]
    if state == "passed":
        if model.get("testBackend") == "pipeline":
            return "全部批次流程均已完成，基础检查及全部适用测试用例均已通过。"
        return "全部批次流程均已完成，所有适用验证项均已通过。"
    if state == "failed":
        if counts["failed"] == 0:
            pending = (
                f"，仍有 {counts['notVerified']} 项运行或视觉检查未验证"
                if counts["notVerified"] else ""
            )
            return f"任务流程已完成，但基础检查未通过{pending}。"
        return f"任务流程已完成，但仍有 {counts['failed']} 项验证失败。"
    if state == "incomplete":
        if model.get("testBackend") == "pipeline" and not counts["notVerified"]:
            return "任务流程已完成，仍有批次未形成完整的测试用例结果。"
        if only_multimodal_skipped(model):
            return "全部批次已登记的基础检查通过；未进行多模态验证（用户跳过）。"
        return f"任务流程已完成，但仍有 {counts['notVerified']} 项运行或视觉检查未验证。"
    return f"任务流程已结束，但仍有 {counts['blocked']} 个问题或批次处于阻塞状态。"


def render_incomplete_batches(items: list[dict[str, Any]]) -> str:
    stopped = [item for item in items if item["batch"].get("status") == "stopped"]
    if not stopped:
        return ""
    body = "".join(
        '<li>'
        f'<code>{esc(item["batch"]["batchId"])}</code>'
        f'<strong>{esc(label(item["batch"].get("status", "stopped")))}</strong>'
        f'<span>{esc(item["batch"].get("risk") or "未记录停止原因")}</span>'
        '</li>'
        for item in stopped
    )
    return f'<section class="section" id="incomplete-batches"><h2>未完成批次</h2><ul class="status-list">{body}</ul></section>'
