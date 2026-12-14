"""用例生命周期：复用执行回执，不要求 Agent 单独上报状态。"""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import tempfile
import os

STATES = {"pending", "executing", "pending_judgment", "judging", "passed", "failed", "blocked", "skipped", "error"}


def read(path):
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict):
        raise ValueError(f"不是 JSON 对象：{path}")
    return data


def inferred(case, result, receipt):
    execution = result.get("exec_result") or result
    status = execution.get("execution_status")
    reason = execution.get("reason") or result.get("reason") or receipt.get("reason", "")
    if status in ("not_executed_gated", "env_mismatch", "blocked") or case.get("executionBinding", {}).get("status") == "unavailable":
        return "blocked", reason or case.get("executionBinding", {}).get("reason", "必要前置条件不满足")
    if status in ("skipped", "skip", "not_executed"):
        return "skipped", reason
    if status in ("error", "failed") or receipt.get("status") == "failed":
        return "error", reason
    if result:
        rows = [r for r in result.get("results", []) if isinstance(r, dict)]
        if result.get("interrupted") or result.get("judgment_status") == "interrupted":
            return "error", reason or "模型调用中断"
        if not result.get("supplementary_health") and (result.get("blocked") or any(r.get("verdict") == "blocked" for r in rows)):
            return "blocked", reason or "判定条件或证据不足"
        if any(r.get("verdict") == "fail" and not r.get("interrupted") for r in rows):
            return "judging", "UX 未通过，等待轻量复核"
        if any(r.get("verdict") == "blocked" for r in rows) or (not result.get("supplementary_health") and result.get("blocked")):
            return "blocked", reason or "判定条件或证据不足"
        if rows and all(r.get("verdict") == "skip" for r in rows):
            return "skipped", reason or "检查不适用"
        if rows and any(r.get("verdict") == "pass" for r in rows) and all(r.get("verdict") in ("pass", "skip") for r in rows):
            return "passed", reason
        if status not in ("executed", "captured", "pending_judgment"):
            return "error", reason or "无有效判定结果"
    if receipt.get("status") in ("blocked",):
        return "blocked", reason
    if receipt.get("status") == "skipped":
        return "skipped", reason
    if receipt.get("status") in ("executed", "completed"):
        return "pending_judgment", reason or "采证完成"
    if receipt.get("status") in ("running", "executing"):
        return "executing", reason
    return "pending", reason


def sync_case(case_dir, status=None, reason=None):
    folder = Path(case_dir)
    receipt_path = folder / "execution-receipt.json"
    receipt = read(receipt_path)
    previous = receipt.get("lifecycle") or {}
    result_path = folder / "result.json"
    case, result = read(folder / "case.json"), read(result_path)
    # 复核改写后契约随终态重推导（v2.2.142）：导入时写入的 contract 不得停留在
    # 复核前结论——false_positive/data_insufficient 改写 verdict 后同步刷新；
    # 守卫与 import_result 一致（UX-HEALTH-/HEALTH- 两代健康命名都排除——仅
    # 报告展示，不输出契约字段；v2.2.142 前只认 UX-HEALTH-，对 v2.2.131 起
    # HEALTH-<digest> 实际命名全部漏拦，run-20261026-203319 12/12 健康用例
    # 被写入伪契约的实证）。
    _cid = str(case.get("caseId") or case.get("id") or "")
    if result.get("post_judgment_review") and not _cid.startswith(("UX-HEALTH-", "HEALTH-")):
        if __package__:
            from .contract_status import derive_contract, derive_state_results
        else:
            from contract_status import derive_contract, derive_state_results
        refreshed = derive_contract(result)
        state_results = derive_state_results(result, case)
        if state_results is not None:
            refreshed["state_results"] = state_results
        if result.get("contract") != refreshed:
            result["contract"] = refreshed
            original_stat = result_path.stat()
            with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=folder,
                                             prefix=".contract-", suffix=".tmp", delete=False) as f:
                temporary = Path(f.name)
                json.dump(result, f, ensure_ascii=False, indent=2)
            try:
                os.replace(temporary, result_path)
                os.utime(result_path, ns=(original_stat.st_atime_ns, original_stat.st_mtime_ns))
            finally:
                temporary.unlink(missing_ok=True)
    # 复核结论是正式结果；必须先验证原始输出、理由及证据，再同步计数和回执。
    if result.get("post_judgment_review") and any(
        r.get("decision") == "false_positive" for r in result.get("execution_review", {}).get("items", [])
    ):
        if __package__:
            from .issue_execution_plan import check_failure_review
        else:
            from issue_execution_plan import check_failure_review
        check_failure_review(folder, result)
        rows = result.get("results", [])
        result.update(total=len(rows), passed=sum(r.get("verdict") == "pass" for r in rows),
                      failed=sum(r.get("verdict") == "fail" for r in rows),
                      skipped=sum(r.get("verdict") == "skip" for r in rows),
                      blocked=sum(r.get("verdict") == "blocked" for r in rows))
        result["success"] = bool(rows) and all(r.get("verdict") in ("pass", "skip") for r in rows)
        original_stat = result_path.stat()
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=folder,
                                         prefix=".review-", suffix=".tmp", delete=False) as f:
            temporary = Path(f.name)
            json.dump(result, f, ensure_ascii=False, indent=2)
        try:
            os.replace(temporary, result_path)
            os.utime(result_path, ns=(original_stat.st_atime_ns, original_stat.st_mtime_ns))
        finally:
            temporary.unlink(missing_ok=True)
    # Agent 复核可能更新单项 verdict；派生摘要必须随真实明细更新。
    if result.get("supplementary_health", {}).get("schema") == "onemulti.supplementary-health/v1":
        if __package__:
            from .supplementary_health import partition, summary
        else:
            from supplementary_health import partition, summary
        adapt, health = partition(result)
        updated = dict(result, adapt_summary=summary(adapt), health_summary=summary(health))
        if updated != result:
            original_stat = result_path.stat()
            temporary = result_path.with_suffix(".json.tmp")
            temporary.write_text(json.dumps(updated, ensure_ascii=False, indent=2), encoding="utf-8")
            temporary.replace(result_path)
            os.utime(result_path, ns=(original_stat.st_atime_ns, original_stat.st_mtime_ns))
            result = updated
    signature = hashlib.sha256(result_path.read_bytes()).hexdigest() if result_path.exists() else None
    evidence_time = previous.get("evidence_mtime_ns") or (receipt_path.stat().st_mtime_ns if receipt_path.exists() else 0)
    if status is None and receipt.get("status") in ("executed", "completed") and result_path.exists() and result_path.stat().st_mtime_ns < evidence_time:
        status, reason = "pending_judgment", "本轮采证尚未判定"
    reviewed_judgment = previous.get("status") == "judging" and bool(result.get("execution_review"))
    if status is None and previous.get("status") in ("judging", "error") and previous.get("result_fingerprint") == signature and not reviewed_judgment:
        return previous  # 判定执行期间不把旧结果重新显示为完成。
    if status is None:
        status, reason = inferred(case, result, receipt)
        if status == "judging" and result.get("execution_review"):
            if __package__:
                from .issue_execution_plan import check_failure_review
            else:
                from issue_execution_plan import check_failure_review
            try:
                check_failure_review(folder, result)
                # Case 整体包含所有检测项；issue 召回另按 Adapt 明细计算。
                if any(r.get("verdict") == "fail" and not r.get("interrupted") for r in result.get("results", [])):
                    status, reason = "failed", "轻量复核后保留 UX 问题（Adapt 或 Health）"
                else:
                    status, reason = inferred(case, result, receipt)
            except (ValueError, OSError, KeyError, TypeError):
                pass
    if status not in STATES:
        raise ValueError(f"未知生命周期：{status}")
    state = dict(status=status, reason=reason or "", source="issue-driven/v1", result_fingerprint=signature)
    # lifecycle 更新不能改变“判定晚于本轮采证”的时间依据。
    if receipt.get("status") in ("executed", "completed"):
        state["evidence_mtime_ns"] = previous.get("evidence_mtime_ns") or receipt_path.stat().st_mtime_ns
    comparable = {k: v for k, v in previous.items() if k != "updated_at"}
    if comparable == state:
        return previous
    state["updated_at"] = datetime.now(timezone.utc).isoformat()
    receipt["lifecycle"] = state
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=folder,
                                     prefix=".lifecycle-", suffix=".tmp", delete=False) as f:
        temporary = Path(f.name)
        json.dump(receipt, f, ensure_ascii=False, indent=2)
    try:
        os.replace(temporary, receipt_path)
    finally:
        temporary.unlink(missing_ok=True)
    return state
