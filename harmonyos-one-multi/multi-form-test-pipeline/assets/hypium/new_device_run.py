"""新增设备补测：探测授权设备、核对历史实际覆盖、分配差集并重建 Cases。"""
import argparse
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import shutil
import sys
import subprocess

if __package__:
    from . import device_capabilities as capabilities
    from .issue_coverage import allocate, validate_cases
    from .issue_execution_plan import build_plan, write_artifacts, case_terminal
    from .regression_run import read, write, clean_definition
    from .new_run import create_run
else:
    import device_capabilities as capabilities
    from issue_coverage import allocate, validate_cases
    from issue_execution_plan import build_plan, write_artifacts, case_terminal
    from regression_run import read, write, clean_definition
    from new_run import create_run


def fingerprint(issue_id, target):
    # 原目标 ID、数组位置、来源形态不影响等价覆盖；检查内容及全部硬约束保留。
    value = dict(issueId=issue_id, target={k: v for k, v in target.items()
                 if k not in ("id", "source", "sourceForms")})
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def safe_path(root, path):
    path = Path(path)
    if not path.resolve().is_relative_to(root):
        raise ValueError("历史产物路径越界：" + str(path))
    return path


def requirements(root):
    data = read(safe_path(root, root / "coverage-requirements.json"))
    if data.get("schema") != "verification-coverage/v1" or not isinstance(data.get("issues"), list):
        raise ValueError("缺少有效的完整 coverage-requirements.json，不能猜测补测范围")
    targets, seen_issues = {}, set()
    for issue in data["issues"]:
        iid = issue.get("issueId")
        if not isinstance(iid, str) or not iid.strip() or iid in seen_issues or not issue.get("targets"):
            raise ValueError("覆盖目标缺少 Issue 或 targets")
        seen_issues.add(iid)
        for target in issue["targets"]:
            key = (iid, target.get("id"))
            if not isinstance(key[1], str) or not key[1] or key in targets:
                raise ValueError("覆盖目标 ID 无效或重复")
            targets[key] = target
    return data, targets


def history_cases(root):
    result = []
    for path in sorted((root / "cases").glob("*/case.json")):
        c = read(safe_path(root, path))
        if c.get("healthEvidenceSet"):
            continue
        if c.get("caseId") != path.parent.name or c.get("id") != c.get("caseId"):
            raise ValueError("历史 Case ID 与目录不一致：" + str(path))
        if c.get("category") not in (None, "adapt", "ux-adapt"):
            continue
        result.append(c)
    return result


def target_keys(case):
    return [(case.get("issueId"), tid) for state in case.get("verifyStates", [])
            for tid in state.get("coverageTargetIds", [])]


def completed(root, case):
    """判定终态、逐项 pass/fail、有效采证共同构成覆盖；不信任单个状态字段。"""
    folder = root / "cases" / case["caseId"]
    try:
        for name in ("case.json", "result.json", "execution-receipt.json", "captures.json", "ux-judge-result.json"):
            safe_path(root, folder / name)
        ok, reason = case_terminal(root, case)
        if not ok:
            return False, reason
        result = read(folder / "result.json")
        rows = result.get("results", [])
        if result.get("judgment_status") != "completed" or not rows or any(
                r.get("verdict") not in ("pass", "fail") or r.get("interrupted") for r in rows):
            return False, "阻塞、跳过、未判定或部分检查未完成"
        captures = read(folder / "captures.json")
        if not isinstance(captures, list) or not captures:
            return False, "缺少实际采证"
        receipt = read(folder / "execution-receipt.json")
        if receipt.get("capture_count", len(captures)) != len(captures):
            return False, "采证数量与回执不一致"
        for capture in captures:
            for field in ("screenshot", "layout_tree"):
                name = capture.get(field)
                if not isinstance(name, str) or not name or Path(name).is_absolute():
                    return False, "采证文件引用无效"
                path = safe_path(folder.resolve(), folder / name)
                if not path.is_file() or not path.stat().st_size:
                    return False, "实际证据缺失或为空"
        return True, "completed"
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        return False, str(exc)


def validate_request(request, project):
    allowed = {"mode", "sourceRun", "historyRuns", "deviceSns"}
    if not isinstance(request, dict) or set(request) - allowed or not {"mode", "sourceRun", "deviceSns"} <= set(request):
        raise ValueError("补测输入需要 mode、sourceRun、deviceSns，可选 historyRuns")
    if request["mode"] != "new_device":
        raise ValueError("mode 必须为 new_device")
    sns = request["deviceSns"]
    if not isinstance(sns, list) or not sns or any(not isinstance(s, str) or not s.strip() for s in sns):
        raise ValueError("deviceSns 必须为本次新增设备 SN 的非空数组")
    histories = request.get("historyRuns", [])
    if not isinstance(histories, list):
        raise ValueError("historyRuns 必须为数组")
    roots = []
    for value in [request["sourceRun"], *histories]:
        if not isinstance(value, str) or not Path(value).is_absolute():
            raise ValueError("历史 run 必须为绝对路径")
        root = Path(value).resolve(strict=True)
        if root.parent != (project / ".onemulti/output").resolve() or not root.name.startswith("run-"):
            raise ValueError("历史 run 必须属于当前工程 .onemulti/output/run-*")
        if root not in roots:
            roots.append(root)
    return roots, list(dict.fromkeys(sns))


def analyze(roots, devices):
    design, base_targets = requirements(roots[0])
    covered, observations = set(), []
    source_cases = history_cases(roots[0])
    for root in roots:
        _, targets = requirements(root)
        for case in history_cases(root):
            keys = target_keys(case)
            ok, reason = completed(root, case)
            if not keys or any(key not in targets for key in keys):
                ok, reason = False, "缺少或未知 coverageTargetIds"
            # 验证定义没有把所要求的断点/方向/设备约束偷换成其他目标。
            for state in case.get("verifyStates", []):
                for tid in state.get("coverageTargetIds", []):
                    target = targets.get((case.get("issueId"), tid), {})
                    for field in ("breakpoint", "orientation", "foldState", "checkKey", "sequenceId", "sequenceOrder"):
                        if field in target and state.get(field) != target[field]:
                            ok, reason = False, "Case 状态与覆盖目标不一致"
                    constraint = target.get("deviceConstraint", {})
                    if constraint.get("sn") and constraint["sn"] != case.get("device_sn"):
                        ok, reason = False, "Case 与指定设备 SN 不一致"
                    if constraint.get("form") and constraint["form"] != case.get("form"):
                        ok, reason = False, "Case 与指定设备类型不一致"
                    if constraint.get("product") or constraint.get("foldFamily"):
                        try:
                            observed = read(safe_path(root, root / "coverage-devices.json"))["devices"]
                            matched = next(d for d in observed if d.get("sn") == case.get("device_sn") and d.get("profileMatched"))
                            if any(matched.get(k) != constraint[k] for k in ("product", "foldFamily") if k in constraint):
                                ok, reason = False, "历史设备型号或家族与硬约束不一致"
                        except (OSError, ValueError, KeyError, StopIteration):
                            ok, reason = False, "缺少历史设备硬约束依据"
            if ok:
                covered.update(fingerprint(iid, targets[(iid, tid)]) for iid, tid in keys)
            observations.append(dict(run=str(root), caseId=case["caseId"], covered=ok, reason=reason))
    pending, already = [], []
    for issue in design["issues"]:
        targets = []
        for target in issue["targets"]:
            key = fingerprint(issue["issueId"], target)
            if key in covered:
                already.append(dict(issueId=issue["issueId"], targetId=target["id"], fingerprint=key))
            else:
                targets.append(deepcopy(target))
        # 同一前后对比序列不可拆半；缺一个状态时重新验证整个序列。
        sequences = {t.get("sequenceId") for t in targets if t.get("sequenceId")}
        if sequences:
            targets = [deepcopy(t) for t in issue["targets"] if t in targets or t.get("sequenceId") in sequences]
        if targets:
            pending.append(dict(issueId=issue["issueId"], targets=targets))
    plan = allocate(pending, devices)
    pending_keys = {fingerprint(i["issueId"], t) for i in pending for t in i["targets"]}
    already = [r for r in already if r["fingerprint"] not in pending_keys]
    return design, base_targets, source_cases, plan, already, observations


def materialize(plan, templates, source):
    """原定义含完整采证及判定需求；只替换绑定和目标状态，不让 AI 重写检查点。"""
    cases, lineage = [], []
    units = list(plan["assignments"])
    # 继续保留缺能力的目标为 unavailable，不能悄悄丢弃。
    unavailable = {}
    for row in plan["unavailable"]:
        t = row["target"]
        key = (row["issueId"], "sequence", t["sequenceId"]) if t.get("sequenceId") else (row["issueId"], "target", t["id"])
        unavailable.setdefault(key, []).append(row)
    for rows in unavailable.values():
        rows.sort(key=lambda r: r["target"].get("sequenceOrder", 0))
        units.append(dict(issueId=rows[0]["issueId"], unavailableReason=rows[0]["reason"], states=[
            dict(targetIds=[r["target"]["id"]], required={k: v for k, v in r["target"].items()
                 if k not in ("id", "source", "sourceForms", "requirement")}) for r in rows]))
    for unit in units:
        required_ids = {tid for row in unit["states"] for tid in row["targetIds"]}
        matches = []
        for c in templates:
            if c.get("issueId") != unit["issueId"]:
                continue
            template_ids = {tid for _, tid in target_keys(c)}
            # 旧设备缺能力时，同义形态目标可能各自 unavailable；新设备分配会将其
            # 合成一个等价目标，可复用其中一个单状态定义，覆盖关联由脚本合并。
            equivalent_single = (len(unit["states"]) == len(c.get("verifyStates", [])) == 1
                                 and bool(template_ids) and template_ids <= required_ids)
            if required_ids <= template_ids or equivalent_single:
                matches.append(c)
        if not matches:
            raise ValueError(f"{unit['issueId']} {sorted(required_ids)} 缺少可复用 Case 定义，不能凭覆盖目标编造操作或提示词")
        original = matches[0]
        case = clean_definition(original, source)
        if len(unit["states"]) != len(original["verifyStates"]):
            raise ValueError("历史 Case 包含额外状态，不能自动删改采证序列")
        signature = json.dumps(dict(issueId=unit["issueId"], targets=sorted(required_ids),
                                    sn=unit.get("device_sn")), sort_keys=True)
        cid = "SUPP-" + hashlib.sha256(signature.encode()).hexdigest()[:20]
        case.update(id=cid, caseId=cid)
        case["verifyStates"] = []
        for row in unit["states"]:
            old = next((s for s in original["verifyStates"] if set(row["targetIds"]) & set(s.get("coverageTargetIds", []))), None)
            if old is None:
                raise ValueError("历史 Case 缺少匹配状态定义")
            state = deepcopy(old)
            for field in ("orientation", "foldState"):
                state.pop(field, None)
            state.update({k: v for k, v in row.get("deviceState", {}).items() if k in ("breakpoint", "orientation", "foldState")})
            state.update(deepcopy(row["required"]), coverageTargetIds=row["targetIds"])
            case["verifyStates"].append(state)
        if unit.get("device_sn"):
            case.update(device_sn=unit["device_sn"], form=unit["form"])
        else:
            case.pop("device_sn", None)
            case["executionBinding"] = dict(status="unavailable", reason=unit["unavailableReason"])
        cases.append(case)
        lineage.append(dict(caseId=cid, sourceCaseId=original["caseId"], issueId=unit["issueId"], targetIds=sorted(required_ids)))
    return cases, lineage


def prepare(request, project_root, authorized, registry=None):
    project = Path(project_root).resolve(strict=True)
    roots, sns = validate_request(request, project)
    # 当前任务授权及登录状态先校验，再触碰设备；只探测本次明确选择的 SN。
    if not isinstance(authorized, list) or any(not isinstance(d, dict) or not isinstance(d.get("sn"), str) or not d["sn"].strip() for d in authorized):
        raise ValueError("必须提供任务授权设备清单及有效 SN")
    by_sn = {}
    for d in authorized:
        if d.get("sn") in by_sn or d.get("loginState") not in ("anonymous", "loggedIn", "unknown"):
            raise ValueError("授权设备重复或缺少当前实测 loginState")
        by_sn[d["sn"]] = d
    if set(sns) - set(by_sn):
        raise ValueError("新增设备未获本任务授权")
    if set(sns) - set(capabilities.connected_devices()):
        raise ValueError("新增设备未连接")
    registry = registry if registry is not None else read(capabilities.DEFAULT_REGISTRY)
    probed = capabilities.probe(sns, registry)
    devices = capabilities.preferred_devices(probed["devices"])
    design, _, templates, plan, already, observations = analyze(roots, devices)
    cases, lineage = materialize(plan, templates, roots[0])
    planning = [by_sn[sn] for sn in sns]
    if cases:
        validate_cases(plan, cases)
        build_plan(cases, planning)
    root = Path(create_run(str(project)))
    try:
        (root / "devices").mkdir()
        write(root / "devices/planning-devices.json", dict(devices=planning))
        write(root / "coverage-devices-registry.json", capabilities.runtime_registry(registry, devices))
        probed["deviceRegistryPath"] = str(root / "coverage-devices-registry.json")
        write(root / "coverage-devices.json", probed)
        write(root / "coverage-requirements.json", design)
        write(root / "coverage-plan.json", plan)
        report = dict(schema="onemulti.new-device/v1", sourceRun=str(roots[0]), historyRuns=[str(r) for r in roots],
                      deviceSns=sns, status="ready" if plan["assignments"] else "unavailable" if cases else "no_new_targets",
                      alreadyCovered=already, historicalCases=observations, cases=lineage,
                      probeFailures=[d for d in probed["devices"] if not d.get("profileMatched")])
        write(root / "new-device.json", report)
        for case in cases:
            folder = root / "cases" / case["caseId"]
            folder.mkdir(parents=True)
            write(folder / "case.json", case)
        if cases:
            write_artifacts(root, root / "devices/planning-devices.json")
        else:
            write(root / "02-test-cases.json", dict(suite="New device supplement", adaptTestCases=[], uxHealthTestCases=[]))
            write(root / "execution-plan.json", dict(schema="issue-execution-plan/v1", cases=[], groups=[], unavailableCases=[], caseDefinitions={}))
    except Exception:
        if root.resolve().parent != (project / ".onemulti/output").resolve() or root.resolve() in roots:
            raise RuntimeError("拒绝清理非本次新建目录")
        shutil.rmtree(root)
        raise
    return root


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True)
    parser.add_argument("--project-root", required=True)
    parser.add_argument("--devices", required=True, help="任务授权设备及当前实测状态，不使用历史状态")
    parser.add_argument("--registry", type=Path, default=capabilities.DEFAULT_REGISTRY)
    args = parser.parse_args()
    try:
        root = prepare(read(args.input), args.project_root, read(args.devices)["devices"], read(args.registry))
    except (OSError, ValueError, KeyError, TypeError, AttributeError, subprocess.SubprocessError) as exc:
        print("新增设备补测准备失败：" + str(exc), file=sys.stderr)
        return 2
    print(root)
    return 0


if __name__ == "__main__":
    sys.exit(main())
