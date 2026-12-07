"""Refresh outer Issue.verification from read-only ADAPT results.

Only status/reason change. Test runs retain progress, cases and history; UX
health never becomes a second Issue list or a replacement acceptance plan.
"""
from copy import deepcopy
from pathlib import Path

from .test_backend import (BackendError, active_runs, backend, digest, inside,
                           read_json, read_runs, selected_issues, write_json)


def refresh_verification(om: Path, issues: list[dict], run: dict) -> list[str]:
    """Match explicit check IDs or the testing Skill's source checkKey, not text."""
    warnings = []
    rows = run.get("effectiveResults", run.get("results", []))
    requirements = {}
    for source in {r.get("sourceRun", run.get("runDir")) for r in rows} - {None}:
        path = inside(om, source) / "coverage-requirements.json"
        try:
            requirements[source] = read_json(path).get("issues", []) if path.is_file() else []
        except BackendError as error:
            warnings.append(str(error))
            requirements[source] = []
    source_warnings = list(warnings)
    for issue in issues:
        iid = issue["issueId"]
        associated = [r for r in rows if r.get("category") == "adaptTestCases" and iid in r.get("issueIds", [])]
        if not issue.get("verification"):
            warnings.append(f"{iid} 缺少已确认的 verification，无法回写检查状态")
        for check in issue.get("verification", []):
            identity = digest({"checkId": check["checkId"], "check": check["check"],
                               "routeId": check["routeId"], "page": issue["page"]})
            matched = []
            covered = {}
            for row in associated:
                if row.get("plan", {}).get("routeId") != check["routeId"]:
                    continue
                source = row.get("sourceRun", run.get("runDir"))
                targets = [t for req in requirements.get(source, []) if req.get("issueId") == iid
                           for t in req.get("targets", [])]
                refs = []
                for ref in row.get("verificationRefs", []):
                    forms = ref.get("sourceForms") or [form for t in targets
                        if t.get("id") in ref.get("coverageTargetIds", []) for form in t.get("sourceForms", [])]
                    if check["form"] in (forms or [row.get("form")]) and (
                        ref.get("checkKey") == identity or ref.get("checkId") == check["checkId"]
                    ):
                        refs.append(ref)
                if refs:
                    matched.append(row)
                    covered.setdefault(source, set()).update(
                        tid for ref in refs for tid in ref.get("coverageTargetIds", []))
            notes = list(source_warnings)
            if not matched:
                notes.append(f"{iid}/{check['checkId']} 缺少明确检查项关联；需测试 Skill 保留 checkId 或 checkKey")
            all_covered = set().union(*covered.values()) if covered else set()
            for source in covered:
                expected = {t["id"] for req in requirements.get(source, []) if req.get("issueId") == iid
                            for t in req.get("targets", []) if t.get("checkKey") == identity
                            and check["form"] in t.get("sourceForms", [])}
                if expected - all_covered:
                    notes.append(f"{iid}/{check['checkId']} 缺少部分已声明覆盖目标的测试结果")
            if matched and not all(row.get("carriedForward") for row in matched):
                notes.extend(run.get("warnings", []))
            statuses = [row["status"] for row in matched]
            status = ("failed" if "failed" in statuses else "not_verified" if notes or not statuses
                      or "not_verified" in statuses else "not_applicable"
                      if all(s == "not_applicable" for s in statuses) else "passed")
            reasons = [row.get("reason") or "测试尚未完成" for row in matched if row["status"] != "passed"]
            check.update(status=status, reason=None if status == "passed" else
                         "；".join(dict.fromkeys([*notes, *reasons])) or "测试尚未完成")
            warnings.extend(notes)
    return list(dict.fromkeys(warnings))


def sync_batch(om: Path, ledger: dict, index: dict, bid: str, *, interrupted: bool = False,
               resume: bool = False) -> list[str]:
    if backend(om, ledger, bid) != "pipeline":
        return []
    records = active_runs(index, bid)
    issues = selected_issues(ledger, bid)
    if not records or records[-1]["data"]["backend"] != "pipeline":
        for issue in issues:
            for check in issue.get("verification", []):
                if check.get("status") != "not_verified":
                    check.update(status="not_verified", reason="尚未读取本批 pipeline 测试结果")
        return []
    if interrupted or resume:
        records[-1]["data"]["interrupted"] = interrupted
    run = read_runs(om, ledger, records)[-1]
    return refresh_verification(om, issues, run)


def sync_project(om: Path, batch_ids: list[str] | None = None, *, interrupted: bool = False) -> list[str]:
    """Recovery/status/report entrypoint. Atomic, idempotent Workflow-only refresh."""
    from .ledger import validate_ledger
    from .reporting import validate_evidence
    ledger_path, index_path = om / "decisions.json", om / "evidence/index.json"
    ledger, index = read_json(ledger_path), read_json(index_path)
    errors = validate_ledger(ledger)
    if errors or index.get("taskId") != ledger["task"]["taskId"]:
        raise BackendError("账本或任务来源无效: " + "; ".join(errors))
    original, original_index = deepcopy(ledger), deepcopy(index)
    warnings = []
    for batch in ledger["batches"]:
        if batch_ids is None or batch["batchId"] in batch_ids:
            warnings.extend(sync_batch(om, ledger, index, batch["batchId"], interrupted=interrupted))
    errors = validate_ledger(ledger)
    if errors:
        raise BackendError("; ".join(errors))
    if ledger != original or index != original_index:
        validate_evidence(index, ledger, om)
        if read_json(ledger_path) != original or read_json(index_path) != original_index:
            return list(dict.fromkeys([*warnings, "同步期间账本或证据已更新，本次未覆盖，请重试同步"]))
        try:
            if index != original_index:
                write_json(index_path, index)
            if ledger != original:
                write_json(ledger_path, ledger)
        except OSError:
            write_json(index_path, original_index)
            write_json(ledger_path, original)
            raise
    return list(dict.fromkeys(warnings))
