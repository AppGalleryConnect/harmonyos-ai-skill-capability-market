"""按显式验证目标分配授权设备；不从 targetForms 猜断点，不操作设备。"""
import argparse
from copy import deepcopy
import json
from pathlib import Path

BREAKPOINTS = {"sm", "md", "lg", "xl"}


def device_rank(device):
    kind = device.get("form")
    family = device.get("foldFamily")
    return (0 if kind == "trifold" or (kind == "foldable" and family == "trifold") else 1 if kind == "foldable" and family == "wide"
            else 2 if kind == "foldable" else 3 if kind == "tablet" else 4,
            device["sn"])


def matches(target, device, state):
    if target.get("breakpoint") and target["breakpoint"] != state.get("breakpoint"):
        return False
    for key in ("orientation", "foldState"):
        if target.get(key) and target[key] != state.get(key):
            return False
    constraint = target.get("deviceConstraint", {})
    return all(device.get(key) == value for key, value in constraint.items())


def allocate(requirements, devices):
    """每个 target 是一个不可再拆的验证义务；只合并同 issue 的等价目标。"""
    seen_sn = set()
    for device in devices:
        if not device.get("sn") or device["sn"] in seen_sn:
            raise ValueError("授权设备 sn 缺失或重复")
        seen_sn.add(device["sn"])
        for state in device.get("states", []):
            if state.get("breakpoint") not in BREAKPOINTS or not state.get("basis"):
                raise ValueError("设备候选状态必须有合法 breakpoint 及能力依据 basis")
    entries, unavailable, seen_ids = [], [], set()
    for req in requirements:
        issue = req.get("issueId")
        targets = req.get("targets")
        if not isinstance(issue, str) or not issue or not isinstance(targets, list) or not targets:
            raise ValueError("每个 issue 必须有 issueId 和非空 targets")
        for target in targets:
            tid = target.get("id")
            if not isinstance(tid, str) or not tid or (issue, tid) in seen_ids:
                raise ValueError("同 issue 的 target id 必须非空且唯一")
            seen_ids.add((issue, tid))
            if not target.get("source") or not target.get("requirement"):
                raise ValueError("target 必须保留 source 和 requirement")
            mode = target.get("coverageMode", "breakpoint")
            if mode not in ("breakpoint", "device"):
                raise ValueError("未知 coverageMode")
            if mode == "breakpoint" and target.get("breakpoint") not in BREAKPOINTS:
                raise ValueError("断点无法确认时不能猜测；保留设备约束并使用 coverageMode=device")
            if mode == "device" and (not target.get("deviceConstraint") or target.get("breakpoint") not in (None, *BREAKPOINTS)):
                raise ValueError("device 模式必须保留明确设备约束，不能编造断点")
            if not isinstance(target.get("sourceForms", []), list):
                raise ValueError("sourceForms 必须是数组")
            if target.get("orientation") not in (None, "portrait", "landscape"):
                raise ValueError("orientation 无效")
            constraint = target.get("deviceConstraint", {})
            if not isinstance(constraint, dict) or set(constraint) - {"sn", "form", "product", "foldFamily"}:
                raise ValueError("未知设备约束，不能静默忽略")
            candidates = []
            for device in sorted(devices, key=device_rank):
                candidates_states = device.get("states", [])
                if mode == "device" and not any(target.get(k) for k in ("breakpoint", "orientation", "foldState")):
                    candidates_states = [dict(basis="设备限定目标；执行时读取当前状态，不预设断点")]
                states = [s for s in candidates_states if matches(target, device, s)]
                if states:
                    # 完全等价候选优先采用设备资料中的第一项，不擅自补旋转要求。
                    candidates.append((device, states[0]))
            entry = dict(issueId=issue, target=deepcopy(target), candidates=candidates)
            if not candidates:
                unavailable.append(dict(issueId=issue, target=deepcopy(target), reason="无满足断点及明确设备/形态约束的授权设备"))
            else:
                entries.append(entry)
    # 对比/切换过程必须在同一设备上完整执行，不能将前后状态拆到不同设备。
    sequences = {}
    for entry in entries:
        sequence = entry["target"].get("sequenceId")
        if sequence:
            sequences.setdefault((entry["issueId"], sequence), []).append(entry)
    for (issue, sequence), members in sequences.items():
        orders = [m["target"].get("sequenceOrder") for m in members]
        if any(type(order) is not int for order in orders) or len(set(orders)) != len(orders):
            raise ValueError("前后对比 sequence 必须有唯一整数 sequenceOrder")
        blocked = any(x["issueId"] == issue and x["target"].get("sequenceId") == sequence for x in unavailable)
        common = set.intersection(*({d["sn"] for d, _ in m["candidates"]} for m in members)) if not blocked else set()
        for member in members:
            member["candidates"] = [(d, state) for d, state in member["candidates"] if d["sn"] in common]
            if not common:
                unavailable.append(dict(issueId=issue, target=deepcopy(member["target"]), reason="无同一授权设备可完整执行前后对比序列"))
    entries = [e for e in entries if e["candidates"]]
    assignments = []
    # 每个 issue 单独分配，先最大化一台设备所覆盖的不同验证义务，再按设备优先级打破平局。
    for issue in dict.fromkeys(x["issueId"] for x in entries):
        pending = [x for x in entries if x["issueId"] == issue]
        while pending:
            choices = []
            for device in devices:
                covered = [x for x in pending if any(d["sn"] == device["sn"] for d, _ in x["candidates"])]
                if covered:
                    # 重复来源不能人为增加设备覆盖权重。
                    signatures = {json.dumps({k:v for k,v in x["target"].items() if k not in ("id", "source", "requirement", "sourceForms")}, sort_keys=True) for x in covered}
                    choices.append((-len(signatures), device_rank(device), device, covered))
            _, _, device, covered = min(choices, key=lambda x:(x[0], x[1]))
            merged = {}
            for entry in covered:
                target = entry["target"]
                state = next(s for d,s in entry["candidates"] if d["sn"] == device["sn"])
                # 指定方向/形态/设备、前后顺序等其他约束不同的目标不能被去重。
                semantic = {k:v for k,v in target.items() if k not in ("id", "source", "requirement", "sourceForms")}
                key = json.dumps(semantic, sort_keys=True)
                if key not in merged:
                    merged[key] = dict(required=deepcopy(semantic), deviceState=deepcopy(state), targetIds=[], sources=[], requirements=[], sourceForms=[])
                row = merged[key]
                row["targetIds"].append(target["id"])
                row["sources"].append(target["source"])
                row["requirements"].append(target["requirement"])
                for form in target.get("sourceForms", []):
                    if form not in row["sourceForms"]:
                        row["sourceForms"].append(form)
            units = {}
            for number, row in enumerate(merged.values()):
                sequence = row["required"].get("sequenceId")
                unit_key = ("sequence", sequence) if sequence else ("single", number)
                units.setdefault(unit_key, []).append(row)
            for rows in units.values():
                if rows[0]["required"].get("sequenceId"):
                    rows.sort(key=lambda row: row["required"]["sequenceOrder"])
                assignments.append(dict(issueId=issue, device_sn=device["sn"], form=device.get("form"), states=rows))
            pending = [x for x in pending if x not in covered]
    return dict(schema="issue-coverage/v1", requirements=deepcopy(requirements), assignments=assignments, unavailable=unavailable)


def validate_cases(plan, cases):
    """验证分配结果没有被 case 生成过程重新按 form 扇出或漏掉。"""
    expected = {}
    units = []
    for assignment in plan["assignments"]:
        units.append({(assignment["issueId"], tid) for state in assignment["states"] for tid in state["targetIds"]})
        for state in assignment["states"]:
            for tid in state["targetIds"]:
                expected[(assignment["issueId"], tid)] = (assignment["device_sn"], state["required"])
    absent = {(r["issueId"], r["target"]["id"]) for r in plan["unavailable"]}
    unavailable_units = {}
    for row in plan["unavailable"]:
        target = row["target"]
        unit = (row["issueId"], "sequence", target["sequenceId"]) if target.get("sequenceId") else (row["issueId"], "single", target["id"])
        unavailable_units.setdefault(unit, set()).add((row["issueId"], target["id"]))
    units.extend(unavailable_units.values())
    seen = set()
    for case in cases:
        if not case.get("verifyStates"):
            raise ValueError("case 缺验证状态")
        case_targets = {(case["issueId"], tid) for state in case["verifyStates"] for tid in state.get("coverageTargetIds", [])}
        if case_targets not in units:
            raise ValueError("一个 case 必须对应一个独立断点/状态目标；仅同一前后对比序列可包含多个状态")
        if len(case["verifyStates"]) > 1:
            sequences = {state.get("sequenceId") for state in case["verifyStates"]}
            if len(sequences) != 1 or not next(iter(sequences)):
                raise ValueError("普通多断点不能塞进同一个 case")
            orders = [state.get("sequenceOrder") for state in case["verifyStates"]]
            if any(type(order) is not int for order in orders) or orders != sorted(set(orders)):
                raise ValueError("前后对比状态顺序不完整或错误")
        for state in case.get("verifyStates", []):
            if not state.get("coverageTargetIds"):
                raise ValueError("每个 case 状态必须关联覆盖目标，不能绕过去重校验")
            for tid in state.get("coverageTargetIds", []):
                key = (case["issueId"], tid)
                if key in seen:
                    raise ValueError(f"验证目标重复执行：{key}")
                seen.add(key)
                if key in absent:
                    if case.get("executionBinding", {}).get("status") != "unavailable":
                        raise ValueError("缺设备目标不能伪造为可执行")
                elif key in expected:
                    sn, required = expected[key]
                    if case.get("device_sn") != sn:
                        raise ValueError("case 设备与断点分配不一致")
                    for field in required:
                        if field == "deviceConstraint":
                            continue
                        if state.get(field) != required[field]:
                            raise ValueError(f"case 丢失明确状态要求：{field}")
                else:
                    raise ValueError(f"未知覆盖目标：{key}")
    if seen != set(expected) | absent:
        raise ValueError("case 未完整关联断点覆盖目标")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--requirements", type=Path, required=True)
    parser.add_argument("--devices", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        requirements = json.loads(args.requirements.read_text(encoding="utf-8-sig"))["issues"]
        devices = json.loads(args.devices.read_text(encoding="utf-8-sig"))["devices"]
        result = allocate(requirements, devices)
        with args.output.open("x", encoding="utf-8") as stream:
            json.dump(result, stream, ensure_ascii=False, indent=2)
    except (ValueError, OSError, KeyError, TypeError) as exc:
        parser.exit(2, str(exc)+"\n")
    print(f"独立用例目标 {len(result['assignments'])}，无法覆盖目标 {len(result['unavailable'])}")

if __name__ == "__main__":
    main()
