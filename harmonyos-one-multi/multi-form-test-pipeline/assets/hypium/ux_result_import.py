#!/usr/bin/env python3
"""Import ux-judge's public output into OneMulti. No Skill execution or model calls.

v2.2.148：判定改为 subagent 编排（ux-judge 2.2.4：emit-jobs → 子 Agent 答题 →
ingest-answers）。本入口职责收敛为两件事：① --mark-judging 在 emit 前标记
「判定中」并校验采证回执/本轮未判（生命周期与闸校验不转移给 subagent）；
② --result 接入 ux-judge 公开产物（公开契约不变）。--judge-command /
--cases 批量派发模式随 config 直调体系退役删除——判定进程不再由本入口拉起。"""
import argparse
import json
if __package__:
    from .case_lifecycle import sync_case
else:
    from case_lifecycle import sync_case
from pathlib import Path

try:
    from .contract_status import derive_contract, derive_state_results, touch_run_state
except ImportError:
    from contract_status import derive_contract, derive_state_results, touch_run_state

SCHEMA = "ux-judge.result/v1"


def validate_result(data, case_id):
    if data.get("schema_version") != SCHEMA:
        raise ValueError("Unsupported UX result schema_version: " + str(data.get("schema_version")))
    if data.get("case_id") != case_id:
        raise ValueError("UX result case_id does not match destination case")
    if data.get("judgment_status") not in ("completed", "blocked", "interrupted"):
        raise ValueError("Invalid judgment_status")
    results = data.get("results")
    if not isinstance(results, list):
        raise ValueError("results must be an array")
    for item in results:
        if not isinstance(item, dict) or not isinstance(item.get("item_id"), str) or not isinstance(item.get("reason"), str) or item.get("verdict") not in ("pass", "fail", "skip", "blocked"):
            raise ValueError("Invalid judgment item")
    counts = {"total": len(results),
              "passed": sum(x["verdict"] == "pass" for x in results),
              "failed": sum(x["verdict"] == "fail" and not x.get("interrupted") for x in results),
              "skipped": sum(x["verdict"] == "skip" for x in results),
              "blocked": sum(x["verdict"] == "blocked" for x in results),
              "interrupted": sum(bool(x.get("interrupted")) for x in results)}
    for key, count in counts.items():
        actual = data.get(key, 0) if key == "interrupted" else data.get(key)
        if type(actual) is not int or actual != count:
            raise ValueError("Invalid or inconsistent count: " + key)
    status = "blocked" if counts["blocked"] else "interrupted" if counts["interrupted"] else "completed"
    success = all(x["verdict"] in ("pass", "skip") and not x.get("interrupted") for x in results)
    if data["judgment_status"] != status or type(data.get("success")) is not bool or data["success"] != success:
        raise ValueError("Inconsistent judgment status/success")
    usage = data.get("tokens")
    if not isinstance(usage, dict) or any(type(usage.get(k)) is not int or usage[k] < 0 for k in ("prompt_tokens", "completion_tokens", "total_tokens")):
        raise ValueError("Invalid token usage")
    return data


def write_json(path, value):
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(path)


def import_result(case_dir, source, *, refresh=True):
    case_dir, source = Path(case_dir).resolve(), Path(source).resolve()
    case = json.loads((case_dir / "case.json").read_text(encoding="utf-8"))
    data = validate_result(json.loads(source.read_text(encoding="utf-8")), case["caseId"])
    if case.get("supplementaryHealth", {}).get("schema") == "onemulti.supplementary-health/v1":
        expected = {item["itemId"] for item in case["detectionItems"]}
        actual = [item["item_id"] for item in data["results"]]
        if len(set(actual)) != len(actual) or set(actual) != expected:
            raise ValueError("Adapt/Health 判定项不完整或重复，不能接入为完整结果")
    target = case_dir / "result.json"
    prior = json.loads(target.read_text(encoding="utf-8")) if target.exists() else {}
    execution = prior.get("exec_result", prior if "total" not in prior else {}) or data.get("exec_result", {})
    if execution.get("execution_status") in ("error", "env_mismatch", "not_executed_gated") or execution.get("login_wall") or execution.get("login_state_preempted"):
        raise ValueError("Execution is blocked/failed; UX output must not replace it")
    # Preserve the public output byte-for-byte before writing the caller's representation.
    raw = case_dir / "ux-judge-result.json"
    if source != raw:
        temporary = raw.with_suffix(".json.tmp")
        temporary.write_bytes(source.read_bytes())
        temporary.replace(raw)
    result = dict(data)
    result["case_dir"] = str(case_dir)
    if case.get("supplementaryHealth", {}).get("schema") == "onemulti.supplementary-health/v1":
        if __package__:
            from .supplementary_health import partition, summary
        else:
            from supplementary_health import partition, summary
        result["supplementary_health"] = case["supplementaryHealth"]
        adapt, health = partition(result)
        result["adapt_summary"] = summary(adapt)
        result["health_summary"] = summary(health)
    if execution:
        result["exec_result"] = execution
    result["ux_judge_source"] = str(raw)
    # v2.2.112 流水线契约：机械推导检查级四态（status/reason，通过为 None）+
    # 按 case.stateMap 分形态 state_results——确定性推导，不改写 verdict、
    # 不推断形态（形态来自转换期声明的 stateMap）。仅 ADAPT（开发契约
    # 「UX Health 仅在报告展示」——UX-HEALTH-/HEALTH- 两代命名都不输出契约字段）
    _cid = str(case.get("caseId") or case.get("id") or "")
    if not _cid.startswith(("UX-HEALTH-", "HEALTH-")):
        result["contract"] = derive_contract(result)
        state_results = derive_state_results(result, case)
        if state_results is not None:
            result["contract"]["state_results"] = state_results
    write_json(target, result)
    sync_case(case_dir, status=inferred_status(case_dir))
    if case_dir.parent.name == "cases":
        touch_run_state(str(case_dir.parent.parent))  # v2.2.112 逐例心跳（Workflow 判 interrupted 依据）
    if refresh and case_dir.parent.name == "cases":
        if __package__:
            from .llm_judge import collect_run_report
        else:
            from llm_judge import collect_run_report
        collect_run_report(str(case_dir.parent.parent))
    return result


def inferred_status(case_dir):
    if __package__:
        from .case_lifecycle import inferred, read
    else:
        from case_lifecycle import inferred, read
    folder = Path(case_dir)
    return inferred(read(folder / "case.json"), read(folder / "result.json"), read(folder / "execution-receipt.json"))[0]


def mark_judging(case_dir, note="正在经 subagent 判定（emit → 子 Agent 答题 → ingest）"):
    """v2.2.148：subagent 判定的「判定中」标记入口（emit 前调用）。

    判定不再经 subprocess 派发（config 直调已退役）——生命周期与组闸校验留在
    本入口：已采证回执、无本轮已判结果、状态可进入判定。subagent 编排
    （ux-judge --emit-jobs → 子 Agent 答题 → --ingest-answers）由当前 Agent
    执行，完成后经 --case-dir --result 接入（ingest 产物落 <case>/result.json，
    直接以该文件为 --result 源接入）。"""
    folder = Path(case_dir).resolve()
    if not (folder / "captures.json").is_file():
        raise ValueError(f"{folder.name}: 尚未完成采证")
    receipt = folder / "execution-receipt.json"
    if not receipt.is_file():
        raise ValueError(f"{folder.name}: 缺少执行回执")
    rec = json.loads(receipt.read_text(encoding="utf-8"))
    if rec.get("status") not in {"executed", "completed"}:
        raise ValueError(f"{folder.name}: 缺少已采证执行回执")
    result_path = folder / "result.json"
    if result_path.exists():
        prior = json.loads(result_path.read_text(encoding="utf-8"))
        evidence_time = (rec.get("lifecycle") or {}).get("evidence_mtime_ns") or receipt.stat().st_mtime_ns
        if prior.get("judgment_status") == "completed" and result_path.stat().st_mtime_ns >= evidence_time:
            raise ValueError(f"{folder.name}: 已有本轮判定，先接入/复核，不重复判定")
    state = inferred_status(folder)
    if state not in {"pending_judgment", "judging", "error"}:
        raise ValueError(f"{folder.name}: 当前状态 {state}，先完成采证或已有结果复核")
    sync_case(folder, "judging", note)
    case = json.loads((folder / "case.json").read_text(encoding="utf-8"))
    return {"case_id": case.get("caseId"), "status": "judging"}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--case-dir", required=True, help="用例目录（--result 接入 / --mark-judging 标记判定中）")
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--result", help="ux-judge 公开结果文件（判定完成后接入；ingest 产物即 <case>/result.json）")
    mode.add_argument("--mark-judging", action="store_true",
                      help="标记判定中（emit 前调用；校验已采证回执与无本轮已判结果）")
    args = ap.parse_args()
    try:
        if args.mark_judging:
            info = mark_judging(args.case_dir)
            print(json.dumps(info, ensure_ascii=False))
            return
        result = import_result(args.case_dir, args.result)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        ap.exit(1, str(exc) + "\n")
    print(json.dumps({k: result[k] for k in ("case_id", "judgment_status", "success")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
