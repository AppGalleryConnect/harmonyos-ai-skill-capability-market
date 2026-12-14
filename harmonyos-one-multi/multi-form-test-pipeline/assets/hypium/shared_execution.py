"""共享采证的内部执行单元。业务 Case、检测项、结果保持独立。"""
import argparse
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import shutil


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def execution_units(cases):
    buckets = {}
    for case in cases:
        # 仅完整相同的结构化采集计划可共享；缺计划不猜测合并。
        states = [{k:v for k,v in s.items() if k not in ("id", "coverageTargetIds")} for s in case["verifyStates"]]
        plan = dict(device=case["device_sn"], page=case["pageIdentity"], states=states,
                    preconditions=case.get("preconditions"), business=case.get("businessPreconditions", []),
                    steps=case.get("test_steps"), captures=case.get("capturePoints"), roles=case.get("healthEvidence", {}))
        plan["page"] = {k:case["pageIdentity"].get(k, "") for k in ("sourcePath", "state")}
        plan["page"]["sourcePath"] = plan["page"]["sourcePath"].replace("\\", "/")
        captures = plan["captures"]
        if captures is not None:
            if not isinstance(captures, list) or any(not isinstance(p, dict) or not isinstance(p.get("id"), str) or not p["id"].strip() for p in captures):
                raise ValueError("capturePoints 必须是包含非空 id 的对象列表")
            if len({p["id"] for p in captures}) != len(captures):
                raise ValueError("capturePoints id 不能重复")
        share = bool(plan["captures"]) and isinstance(plan["steps"], list) and bool(plan["steps"])
        key = canonical(plan) if share else case["caseId"]
        if key not in buckets:
            buckets[key] = dict(id="E-"+hashlib.sha256(key.encode()).hexdigest()[:20],
                                primaryCaseId=case["caseId"], caseIds=[], capturePoints=deepcopy(plan["captures"] or []),
                                requiredStates=states)
        buckets[key]["caseIds"].append(case["caseId"])
    return list(buckets.values())


def sync_unit(root, unit):
    """采证一次后安全分发副本；不覆盖结果、不改变已有证据，不复制结果或 token。"""
    root = Path(root).resolve()
    cases_root = root / "cases"
    folders = []
    for cid in unit["caseIds"]:
        folder = (cases_root / cid).resolve()
        if folder.parent != cases_root.resolve():
            raise ValueError("共享执行 case 路径越界")
        folders.append(folder)
    if unit["primaryCaseId"] not in unit["caseIds"]:
        raise ValueError("共享来源不属于执行单元")
    # 独立执行单元没有需要分发的接收方，也不要求补写共享采集计划。
    if len(folders) == 1:
        return unit["caseIds"]
    source = (cases_root / unit["primaryCaseId"]).resolve()
    captures = json.loads((source/"captures.json").read_text(encoding="utf-8-sig"))
    receipt = json.loads((source/"execution-receipt.json").read_text(encoding="utf-8-sig"))
    if receipt.get("status") not in ("executed", "completed") or not captures:
        raise ValueError("共享采证来源尚未完成")
    expected = {p["id"] for p in unit["capturePoints"]}
    if {c["capture_id"] for c in captures} != expected or len(captures) != len(expected):
        raise ValueError("共享采证与完整采集计划不一致")
    files = []
    for cap in captures:
        for field in ("screenshot", "layout_tree"):
            path = (source / cap[field]).resolve()
            if not path.is_relative_to(source.resolve()) or not path.is_file():
                raise ValueError("共享证据缺失或越界")
            files.append((cap[field], path))
    # 先验证全部接收方，再写入，不因后一个 Case 冲突而部分覆盖。
    for folder in folders:
        if folder == source:
            continue
        if (folder/"result.json").exists():
            raise ValueError("共享采证不能覆盖已有判定")
        cp = folder/"captures.json"
        if cp.exists() and json.loads(cp.read_text(encoding="utf-8-sig")) != captures:
            raise ValueError("接收 Case 已有不同采证")
        for relative, path in files:
            target = (folder/relative).resolve()
            if not target.is_relative_to(folder):
                raise ValueError("接收证据路径越界")
            if target.exists() and target.read_bytes() != path.read_bytes():
                raise ValueError("接收 Case 已有不同证据")
    for folder in folders:
        if folder == source:
            continue
        for relative, path in files:
            target = folder/relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, target)
        (folder/"captures.json").write_text(json.dumps(captures,ensure_ascii=False,indent=2),encoding="utf-8")
        copied = dict(receipt, status="executed", capture_count=len(captures), sharedExecutionUnit=unit["id"],
                      sharedFromCaseId=unit["primaryCaseId"])
        copied.pop("lifecycle", None)
        (folder/"execution-receipt.json").write_text(json.dumps(copied,ensure_ascii=False,indent=2),encoding="utf-8")
    return unit["caseIds"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-dir", required=True, type=Path)
    parser.add_argument("--unit", required=True)
    args = parser.parse_args()
    if __package__:
        from .issue_execution_plan import next_group
    else:
        from issue_execution_plan import next_group
    group = next_group(args.run_dir).get("group") or {}
    unit = next((u for u in group.get("executionUnits",[]) if u["id"] == args.unit), None)
    if not unit:
        parser.error("仅允许同步当前组的执行单元")
    print(json.dumps({"caseIds":sync_unit(args.run_dir,unit)},ensure_ascii=False))


if __name__ == "__main__":
    main()
