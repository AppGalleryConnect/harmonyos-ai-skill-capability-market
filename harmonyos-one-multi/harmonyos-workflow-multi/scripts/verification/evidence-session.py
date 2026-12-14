#!/usr/bin/env python3
"""直接向正式 evidence 索引和账本原子登记一轮验证事实。"""

from __future__ import annotations

import argparse
from copy import deepcopy
import json
import os
from pathlib import Path, PureWindowsPath
import sys
import tempfile
from typing import Any

SCRIPT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPT_ROOT))

from onemulti.ledger import (LedgerError, add_verification, atomic_write,
                            load_ledger, validate_verification)  # noqa: E402
from onemulti.route_map import RouteMapError, load_route_map, validate_verification_routes  # noqa: E402


def read_json(path: str) -> Any:
    return json.load(sys.stdin) if path == "-" else json.loads(Path(path).read_text(encoding="utf-8"))


def write_atomic(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=f".{path.name}-", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(data, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def restore(path: Path, content: bytes) -> None:
    fd, temporary = tempfile.mkstemp(prefix=f".{path.name}-restore-", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def plan_keys(ledger: dict[str, Any]) -> set[tuple[str, str, str]]:
    batch_id = ledger.get("task", {}).get("currentBatch")
    return {
        (issue["issueId"], plan["form"], plan["checkId"])
        for issue in ledger["issues"]
        if issue.get("batchId") == batch_id and issue.get("changeStatus") == "modified"
        for plan in issue.get("verification", [])
    }


def next_id(entries: list[dict[str, Any]]) -> str:
    used = {str(item.get("evidenceId")) for item in entries}
    number = 1
    while f"E-AUTO-{number:04d}" in used:
        number += 1
    return f"E-AUTO-{number:04d}"


def normalize_links(raw: Any, plans: set[tuple[str, str, str]], issue_ids: set[str]) -> list[dict[str, str]]:
    if not isinstance(raw, list) or not raw:
        raise LedgerError("links 必须为非空数组")
    result: list[dict[str, str]] = []
    for link in raw:
        if not isinstance(link, dict):
            raise LedgerError("link 必须为对象")
        if {"issueId", "form", "checkId"} <= set(link) and (
            link["issueId"], link["form"], link["checkId"]
        ) in plans:
            result.append({key: link[key] for key in ("issueId", "form", "checkId")})
        elif "issueId" in link and not ({"form", "checkId"} & set(link)) \
                and link["issueId"] in issue_ids:
            result.append({"issueId": link["issueId"]})
        else:
            raise LedgerError("link 必须命中已确认 issue 或 verification")
    return result


def entry(index: dict[str, Any], kind: str, round_number: int,
          links: list[dict[str, str]], *, data: dict[str, Any] | None = None,
          path: str | None = None) -> dict[str, Any]:
    value = {
        "evidenceId": next_id(index["entries"]), "type": kind,
        "round": round_number, "links": links,
    }
    value["data" if data is not None else "path"] = data if data is not None else path
    return value


def aggregate_status(statuses: list[str]) -> str:
    if "failed" in statuses:
        return "failed"
    if "not_verified" in statuses:
        return "not_verified"
    if statuses and all(status == "not_applicable" for status in statuses):
        return "not_applicable"
    if statuses and all(status in {"passed", "not_applicable"} for status in statuses):
        return "passed"
    return "not_verified"


def validate_current_batch_results(ledger: dict[str, Any]) -> None:
    """Validate only frozen Step 4 targets; global consistency belongs to Step 5."""
    batch_id = ledger.get("task", {}).get("currentBatch")
    targets = [
        issue for issue in ledger.get("issues", [])
        if issue.get("batchId") == batch_id
        and issue.get("changeStatus") == "modified"
    ]
    if not targets:
        raise LedgerError("当前已确认批次没有可校验的已修改 issue")
    for issue in targets:
        errors = validate_verification(issue, issue["issueId"])
        if errors:
            raise LedgerError("；".join(errors))


def normalize_result(raw: Any, plans: set[tuple[str, str, str]]) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise LedgerError("result 必须为对象")
    required = {"issueId", "form", "checkId", "status"}
    if not required <= set(raw):
        raise LedgerError("result 只需 issueId/form/checkId/status，未通过时增加 reason")
    key = (raw["issueId"], raw["form"], raw["checkId"])
    if key not in plans:
        raise LedgerError("result 不属于已确认 verification")
    status = raw["status"]
    if status not in {"passed", "failed", "not_verified", "not_applicable"}:
        raise LedgerError("result status 无效")
    reason = raw.get("reason")
    if status == "passed":
        reason = None
    elif not isinstance(reason, str) or not reason.strip():
        raise LedgerError("未通过结果必须填写 reason")
    result = {"issueId": key[0], "form": key[1], "checkId": key[2], "status": status, "reason": reason}
    if "method" in raw:
        if raw["method"] != "multimodal":
            raise LedgerError("result method 只接受 multimodal；其他验证方式无需填写")
        result["method"] = "multimodal"
    if "repairSummary" in raw:
        summary = raw["repairSummary"]
        if not isinstance(summary, str) or not summary.strip():
            raise LedgerError("repairSummary 必须为本轮重测前实际代码修复的非空说明")
        if result.get("method") != "multimodal":
            raise LedgerError("repairSummary 必须与 method=multimodal 一起填写")
        result["repairSummary"] = summary.strip()
    return result


def has_round_screenshot(index: dict[str, Any], om: Path, batch_id: str,
                         round_number: int, key: tuple[str, str, str]) -> bool:
    """只采信本轮已登记、本地存在且精确关联检查项的截图。"""
    expected_dir = Path("evidence") / batch_id / f"round-{round_number}"
    for item in index["entries"]:
        if item.get("type") != "screenshot" or item.get("round") != round_number:
            continue
        if not any(
            isinstance(link, dict)
            and tuple(link.get(name) for name in ("issueId", "form", "checkId")) == key
            for link in item.get("links", [])
        ):
            continue
        path = item.get("path")
        if not isinstance(path, str) or not path:
            continue
        relative = Path(path)
        target = (om / relative).resolve()
        try:
            target.relative_to(om.resolve())
        except ValueError:
            continue
        if relative.parent == expected_dir and target.is_file():
            return True
    return False


def command_record_batch(args: argparse.Namespace) -> dict[str, Any]:
    root = Path(args.project).resolve()
    om = root / ".onemulti"
    index_path = om / "evidence" / "index.json"
    ledger_path = om / "decisions.json"
    ledger = load_ledger(str(ledger_path))
    index = json.loads(index_path.read_text(encoding="utf-8"))
    if not {"schemaVersion", "taskId", "entries"} <= set(index) or index.get("schemaVersion") != 3:
        raise LedgerError("evidence/index.json 必须是 schema v3")
    if index.get("taskId") != ledger.get("task", {}).get("taskId") or not isinstance(index.get("entries"), list):
        raise LedgerError("evidence/index.json taskId 或 entries 无效")
    raw = read_json(args.input)
    if not isinstance(raw, dict) or not {"round", "commands", "artifacts", "results"} <= set(raw):
        raise LedgerError("batch 必须包含 round/commands/artifacts/results")
    round_number = raw["round"]
    if not isinstance(round_number, int) or isinstance(round_number, bool) or not 1 <= round_number <= 5:
        raise LedgerError("round 必须为 1..5")
    if not all(isinstance(raw[name], list) for name in ("commands", "artifacts", "results")):
        raise LedgerError("commands/artifacts/results 必须为数组")

    batch_id = ledger.get("task", {}).get("currentBatch")
    current_batch = next(
        (item for item in ledger.get("batches", []) if item.get("batchId") == batch_id),
        None,
    )
    if current_batch is None:
        raise LedgerError("无法从账本确定有效 task.currentBatch")
    plans = plan_keys(ledger)
    issue_ids = {
        issue["issueId"] for issue in ledger["issues"]
        if issue.get("batchId") == batch_id and issue.get("changeStatus") == "modified"
    }
    if not plans or not issue_ids:
        raise LedgerError("当前已确认批次缺少可验证的已修改 issue")
    next_index = deepcopy(index)
    added: list[str] = []
    for item in raw["commands"]:
        if not isinstance(item, dict) or not {"argv", "exitCode", "links"} <= set(item):
            raise LedgerError("command 需要 argv/exitCode/links，可选失败诊断字段")
        argv = item["argv"]
        if not isinstance(argv, list) or not argv or not all(isinstance(value, str) and value for value in argv):
            raise LedgerError("command argv 必须为非空字符串数组")
        exit_code = item["exitCode"]
        if not isinstance(exit_code, int) or isinstance(exit_code, bool):
            raise LedgerError("command exitCode 必须为整数")
        data = {"argv": argv, "exitCode": exit_code}
        if "cwd" in item:
            cwd = item["cwd"]
            if not isinstance(cwd, str) or not cwd.strip():
                raise LedgerError("command cwd 必须为任务根相对目录")
            relative = Path(cwd.replace("\\", "/"))
            if relative.is_absolute() or PureWindowsPath(cwd).anchor or ".." in relative.parts:
                raise LedgerError("command cwd 不得是绝对路径或包含 ..")
            try:
                (root / relative).resolve().relative_to(root)
            except ValueError as error:
                raise LedgerError("command cwd 越出任务根目录") from error
            data["cwd"] = relative.as_posix()
        for name in ("phase", "sourceSha256", "checkContextSha256"):
            if item.get(name):
                data[name] = str(item[name])
        if exit_code != 0:
            reason = item.get("reason")
            if not isinstance(reason, str) or not reason.strip():
                raise LedgerError("失败命令必须包含非空 reason")
            data["reason"] = reason.strip()
            for name in ("stdout", "stderr"):
                if item.get(name):
                    data[name] = str(item[name])
        value = entry(next_index, "command", round_number,
                      normalize_links(item["links"], plans, issue_ids), data=data)
        next_index["entries"].append(value)
        added.append(value["evidenceId"])

    for item in raw["artifacts"]:
        if not isinstance(item, dict) or not {"type", "path", "links"} <= set(item):
            raise LedgerError("artifact 只需 type/path/links")
        relative = Path(str(item["path"]))
        target = (om / relative).resolve()
        try:
            target.relative_to(om.resolve())
        except ValueError as error:
            raise LedgerError("artifact 路径越出 .onemulti") from error
        expected_dir = Path("evidence") / batch_id / f"round-{round_number}"
        if not target.is_file() or relative.parent != expected_dir:
            raise LedgerError(f"轮次产物必须已存在于 {expected_dir.as_posix()}/")
        value = entry(next_index, str(item["type"]), round_number,
                      normalize_links(item["links"], plans, issue_ids), path=relative.as_posix())
        next_index["entries"].append(value)
        added.append(value["evidenceId"])

    next_ledger = deepcopy(ledger)
    seen: set[tuple[str, str, str]] = set()
    recorded: list[str] = []
    normalized_results = [normalize_result(item, plans) for item in raw["results"]]
    for result in normalized_results:
        key = (result["issueId"], result["form"], result["checkId"])
        if key in seen:
            raise LedgerError(f"本批次包含重复 result: {'/'.join(key)}")
        seen.add(key)
        if result.get("method") == "multimodal" and not has_round_screenshot(
            next_index, om, batch_id, round_number, key
        ):
            raise LedgerError(f"多模态结果 {'/'.join(key)} 缺少本轮已登记且存在的关联截图")
        value = entry(
            next_index, "verification_result", round_number,
            [{name: result[name] for name in ("issueId", "form", "checkId")}],
            data={name: result[name] for name in ("status", "reason", "method", "repairSummary")
                  if name in result},
        )
        next_index["entries"].append(value)
        added.append(value["evidenceId"])
        add_verification(next_ledger, result["issueId"], {
            name: result[name] for name in ("form", "checkId", "status", "reason")
        })
        recorded.append("/".join(key))

    if normalized_results:
        validate_current_batch_results(next_ledger)
        if any(result["status"] == "passed" for result in normalized_results):
            try:
                routes = load_route_map(str(om / "output" / "route-map.json"))
                validate_verification_routes(routes, next_ledger)
            except RouteMapError as error:
                raise LedgerError(str(error)) from error

    old_index, old_ledger = index_path.read_bytes(), ledger_path.read_bytes()
    try:
        write_atomic(index_path, next_index)
        atomic_write(str(ledger_path), next_ledger)
    except Exception:
        restore(index_path, old_index)
        restore(ledger_path, old_ledger)
        raise
    return {
        "entries": added, "results": recorded,
        "failedResults": [result for result in normalized_results if result["status"] == "failed"],
        "multimodalFailedIssueCount": len({
            result["issueId"] for result in normalized_results
            if result["status"] == "failed" and result.get("method") == "multimodal"
        }),
    }


def parser() -> argparse.ArgumentParser:
    result = argparse.ArgumentParser(description=__doc__)
    commands = result.add_subparsers(dest="command", required=True)
    command = commands.add_parser("record-batch")
    command.add_argument("project", nargs="?", default=".")
    command.add_argument("--input", default="-", help="JSON 文件；默认从 stdin 读取")
    command.set_defaults(handler=command_record_batch)
    return result


def main() -> int:
    args = parser().parse_args()
    try:
        print(json.dumps({"ok": True, **args.handler(args)}, ensure_ascii=False))
        return 0
    except (LedgerError, OSError, TypeError, ValueError, json.JSONDecodeError) as error:
        print(json.dumps({"ok": False, "error": str(error)}, ensure_ascii=False), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
