"""Issue-driven 执行实例的确定性分组；不连接设备，不推断页面或登录状态。"""
import argparse
from copy import deepcopy
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile


if __package__:
    from .test_input import load_test_input
else:
    from test_input import load_test_input


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def text(value, field):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field} 必须为非空字符串")
    return value


def build_plan(cases, devices):
    """devices 是本任务授权设备及环境准备实测状态，绝不自动选择在线设备。"""
    if not isinstance(cases, list) or not cases:
        raise ValueError("cases 必须为非空数组")
    authorized = {}
    for device in devices:
        sn = text(device.get("sn"), "devices.sn")
        if sn in authorized:
            raise ValueError(f"重复设备：{sn}")
        if device.get("loginState") not in ("anonymous", "loggedIn", "unknown"):
            raise ValueError(f"{sn}: loginState 必须为实测 anonymous/loggedIn/unknown")
        authorized[sn] = device
    seen, buckets, excluded, entries = set(), {}, [], []
    for index, original in enumerate(cases):
        c = deepcopy(original)
        if c.get("category") not in (None, "adapt", "ux-adapt"):
            raise ValueError("当前分支仅支持 Adapt")
        cid = text(c.get("caseId"), "caseId")
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", cid) or c.get("id") != cid or cid in seen:
            raise ValueError(f"{cid}: ID 重复、不安全或 id/caseId 不一致")
        seen.add(cid)
        text(c.get("issueId"), f"{cid}.issueId")
        text(c.get("page"), f"{cid}.page")
        # 无设备目标保留为显式非执行记录，不能因为忘写 SN 静默跳过。
        binding = c.get("executionBinding", {})
        if binding.get("status") == "unavailable":
            text(binding.get("reason"), f"{cid}.executionBinding.reason")
            if c.get("device_sn"):
                raise ValueError(f"{cid}: unavailable 不应绑定 SN")
            excluded.append(dict(caseId=cid, reason=binding["reason"]))
            entries.append(dict(caseId=cid, status="unavailable", reason=binding["reason"]))
            continue
        sn = text(c.get("device_sn"), f"{cid}.device_sn")
        if sn not in authorized:
            raise ValueError(f"{cid}: 未授权设备 {sn}")
        identity = c.get("pageIdentity", {})
        source = text(identity.get("sourcePath"), f"{cid}.pageIdentity.sourcePath").replace("\\", "/")
        if source.startswith("/") or ":" in source or ".." in source.split("/"):
            raise ValueError(f"{cid}: sourcePath 必须是工程内的相对源码路径")
        state = identity.get("state", "")
        if not isinstance(state, str):
            raise ValueError(f"{cid}.pageIdentity.state 必须为字符串，无状态用空串")
        page_id = canonical(dict(sourcePath=source, state=state))
        if not isinstance(c.get("routeId"), str):
            raise ValueError(f"{cid}: routeId 必须为字符串，缺失时用空串并在页面依据中说明")
        pre = c.get("preconditions", {})
        anchor = pre.get("startAnchor", {})
        if anchor.get("type") not in ("home", "login", "onboarding") or not (anchor.get("key") or anchor.get("text")):
            raise ValueError(f"{cid}: startAnchor 必须含合法 type 和可观察 key/text")
        login = pre.get("loginState")
        if login not in ("any", "anonymous", "loggedIn"):
            raise ValueError(f"{cid}: loginState 必须显式填写 any/anonymous/loggedIn")
        if anchor["type"] in ("login", "onboarding") and login == "loggedIn":
            raise ValueError(f"{cid}: 锚点与已登录要求冲突")
        if "firstLaunch" in pre or "availableStartAnchors" in pre:
            raise ValueError(f"{cid}: 不接受旧锚点字段")
        constraints = c.get("executionConstraints", {})
        if type(constraints.get("isolated", False)) is not bool:
            raise ValueError(f"{cid}: isolated 必须是布尔值")
        states = c.get("verifyStates")
        if not isinstance(states, list) or not states:
            raise ValueError(f"{cid}: verifyStates 必须非空；无指定形态也需一个当前态")
        state_ids = set()
        for state in states:
            sid = text(state.get("id"), f"{cid}.state.id")
            if sid in state_ids or state.get("entryTiming") not in ("on_page", "before_navigation"):
                raise ValueError(f"{cid}: 状态 ID 重复或 entryTiming 缺失/无效")
            state_ids.add(sid)
        # 默认仅按设备、源码页面与状态归组。明确的登录冲突、首次启动与导航前形态要求例外拆组。
        isolated = constraints.get("isolated", False) or any(s["entryTiming"] == "before_navigation" for s in states) or anchor["type"] == "onboarding"
        base = (sn, page_id, cid if isolated else "")
        # any 优先留在设备当前实测状态，不被较早出现的另一登录组吸走。
        effective_login = authorized[sn]["loginState"] if login == "any" else login
        key = (*base, effective_login)
        if key in buckets and login != "any":
            buckets[key]["preconditions"]["loginState"] = login
        if key not in buckets:
            buckets[key] = dict(device_sn=sn, page=c["page"], pageIdentity=dict(sourcePath=source, state=identity.get("state", "")),
                                preconditions=deepcopy(pre), businessPreconditions=c.get("businessPreconditions", []),
                                caseIds=[], routeIds=[], checks=[], plannedBreakpoints=[],
                                groupingReason="同设备、页面源码路径与内容状态；明确执行冲突例外拆组" if not isolated else "独立执行：首次启动、明确冲突或导航前设置形态",
                                memberBasis=[], firstIndex=index, isolated=isolated)
        group = buckets[key]
        group["caseIds"].append(cid)
        if c["routeId"] not in group["routeIds"]:
            group["routeIds"].append(c["routeId"])
        group["memberBasis"].append(dict(caseId=cid, pageIdentity=deepcopy(identity),
                                       preconditions=pre, businessPreconditions=c.get("businessPreconditions", [])))
        for state in states:
            group["checks"].append(dict(caseId=cid, stateId=state["id"], requiredState=state,
                                        restartBeforeNavigation=state["entryTiming"] == "before_navigation"))
            bp = state.get("breakpoint")
            if bp and bp not in group["plannedBreakpoints"]:
                group["plannedBreakpoints"].append(bp)
        entries.append(dict(caseId=cid, status="planned"))
    def rank(group):
        anchor = group["preconditions"]["startAnchor"]["type"]
        login = group["preconditions"]["loginState"]
        current = authorized[group["device_sn"]]["loginState"]
        # 不自动登录/退出。当前状态兼容组优先，毁坏状态的重装最后。
        phase = 2 if anchor == "onboarding" else (0 if login == "any" or login == current else 1)
        return list(authorized).index(group["device_sn"]), phase, group["firstIndex"]
    groups = sorted(buckets.values(), key=rank)
    case_group = {}
    for i, group in enumerate(groups, 1):
        group["id"] = f"G{i:03d}"
        del group["firstIndex"]
        for cid in group["caseIds"]:
            case_group[cid] = group["id"]
    for entry in entries:
        if entry["caseId"] in case_group:
            entry["groupId"] = case_group[entry["caseId"]]
    if __package__:
        from .shared_execution import execution_units
    else:
        from shared_execution import execution_units
    for group in groups:
        group["executionUnits"] = execution_units([c for c in cases if c["caseId"] in group["caseIds"]])
    return dict(schema="issue-execution-plan/v1", cases=entries, groups=groups, unavailableCases=excluded,
                requires_state_observation=any(d["loginState"] == "unknown" for d in devices))


def read_cases(root):
    cases, seen = [], set()
    for path in sorted((root / "cases").glob("*/case.json")):
        if not path.resolve().is_relative_to((root / "cases").resolve()):
            raise ValueError(f"case 路径越界：{path}")
        c = json.loads(path.read_text(encoding="utf-8-sig"))
        if c.get("healthEvidenceSet", {}).get("schema") == "onemulti.health-evidence/v1":
            continue
        cid = text(c.get("caseId"), "caseId")
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", cid) or c.get("id") != cid or cid in seen:
            raise ValueError(f"{cid}: ID 重复、不安全或 id/caseId 不一致")
        if cid != path.parent.name:
            raise ValueError(f"目录与 caseId 不一致：{path}")
        text(c.get("page"), f"{cid}.page")
        if c.get("category") not in (None, "adapt", "ux-adapt"):
            raise ValueError(f"{cid}: 当前分支仅支持 Adapt，不支持 category={c.get('category')}")
        text(c.get("issueId"), f"{cid}.issueId")
        seen.add(cid)
        cases.append(c)
    if not cases:
        raise ValueError("没有 cases/*/case.json")
    return cases


def build_index(cases, root):
    """保留完整定义，避免兼容消费者需要字段时由 AI 另维护一份索引。"""
    manifest, _ = load_test_input(root)
    provenance = ({"source": "manifest", "issueIds": manifest["issueIds"]} if manifest
                  else {"source": "decisions"})
    return dict(suite="Issue-driven verification", run_dir=str(root.resolve()),
                generated_from={"cases": "cases/*/case.json"},
                testInput=provenance,
                adaptTestCases=[deepcopy(c) for c in cases],
                uxHealthTestCases=health_definitions(root))


def health_definitions(root):
    if __package__:
        from .health_cases import health_cases
    else:
        from health_cases import health_cases
    return health_cases(root)


def planning_fingerprints(cases):
    fields = ("id", "caseId", "issueId", "page", "routeId", "device_sn", "executionBinding",
              "pageIdentity", "preconditions", "businessPreconditions", "executionConstraints", "verifyStates", "sourceTargetForms", "capturePoints", "test_steps", "healthEvidence")
    return {c["caseId"]: hashlib.sha256(canonical({k: c.get(k) for k in fields}).encode("utf-8")).hexdigest()
            for c in cases}


def validate_coverage(root, cases, plan=None):
    path = root / "coverage-plan.json"
    if not path.exists():
        if plan and plan.get("coverageFingerprint"):
            raise ValueError("断点覆盖计划缺失")
        return None
    raw = path.read_bytes()
    fingerprint = hashlib.sha256(raw).hexdigest()
    if plan and plan.get("coverageFingerprint") != fingerprint:
        raise ValueError("断点覆盖计划已改变，不能继续旧执行安排")
    coverage = json.loads(raw.decode("utf-8-sig"))
    if coverage.get("schema") != "issue-coverage/v1":
        raise ValueError("未知断点覆盖计划")
    if __package__:
        from .issue_coverage import validate_cases
    else:
        from issue_coverage import validate_cases
    validate_cases(coverage, cases)
    return fingerprint


def write_artifacts(root, devices_path=None, refresh_index=False):
    """同一锁内校验后写入；计划最后发布，仅更新索引时不触碰计划。"""
    lock = root / ".issue-plan.lock"
    # 独占锁避免两个命令同时将不同的文件集写入同一 run。
    with lock.open("x", encoding="utf-8"):
        pass
    try:
        plan_path, index_path = root / "execution-plan.json", root / "02-test-cases.json"
        if not refresh_index and plan_path.exists():
            raise ValueError("execution-plan.json 已存在，不能覆盖；仅同步非分组字段请用 --refresh-index")
        cases = read_cases(root)
        # 终检（双保险）：绑定输入在场且合法时，所有 case 的 issueId 必须落在其范围内。
        manifest, _ = load_test_input(root)
        if manifest:
            allowed = set(manifest["issueIds"])
            beyond = sorted(c["caseId"] + "(" + c["issueId"] + ")"
                            for c in cases if c["issueId"] not in allowed)
            if beyond:
                raise ValueError("以下用例超出 test-input 绑定范围：" + ", ".join(beyond))
        fingerprints = planning_fingerprints(cases)
        if refresh_index:
            plan = json.loads(plan_path.read_text(encoding="utf-8-sig"))
            if plan.get("schema") != "issue-execution-plan/v1" or plan.get("caseDefinitions") != fingerprints:
                raise ValueError("Adapt 分组字段或用例集合已改变，不能仅更新索引；需显式修正执行安排")
        else:
            if devices_path is None:
                raise ValueError("生成计划必须提供 --devices")
            devices = json.loads(devices_path.read_text(encoding="utf-8-sig"))["devices"]
            plan = build_plan([c for c in cases], devices)
            plan["caseDefinitions"] = fingerprints
        coverage_fingerprint = validate_coverage(root, cases, plan if refresh_index else None)
        if coverage_fingerprint:
            plan["coverageFingerprint"] = coverage_fingerprint
        # 所有内容先序列化和校验；临时文件与目标同目录，以原子替换防止读到半截 JSON。
        index = build_index(cases, root)
        payloads = [(index_path, json.dumps(index, ensure_ascii=False, indent=2))]
        if not refresh_index:
            payloads.append((plan_path, json.dumps(plan, ensure_ascii=False, indent=2)))
        staged = []
        old_index = index_path.read_bytes() if index_path.exists() else None
        published_index = False
        try:
            for target, content in payloads:
                with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=root,
                                                 prefix=".issue-plan-", suffix=".tmp", delete=False) as stream:
                    staged.append((Path(stream.name), target))
                    stream.write(content)
            for source, target in staged:
                os.replace(source, target)
                if target == index_path:
                    published_index = True
        except OSError:
            if published_index and not refresh_index:
                if old_index is None:
                    index_path.unlink()
                else:
                    index_path.write_bytes(old_index)
            raise
        finally:
            for source, _ in staged:
                source.unlink(missing_ok=True)
        if __package__:
            from .case_lifecycle import sync_case
        else:
            from case_lifecycle import sync_case
        for case in cases:
            sync_case(root / "cases" / case["caseId"])
        return index, plan
    finally:
        lock.unlink(missing_ok=True)


def check_failure_review(folder, result):
    """复核属于执行侧元数据；原始 UX 输出保留，不能以空备注替代。"""
    failed = [r for r in result.get("results", []) if r.get("verdict") == "fail" and not r.get("interrupted")]
    raw_path = folder / "ux-judge-result.json"
    if raw_path.exists():
        raw = json.loads(raw_path.read_text(encoding="utf-8-sig"))
        if raw.get("case_id") != result.get("case_id"):
            raise ValueError("原始判定与复核结果 case_id 不一致")
        failed += [r for r in raw.get("results", []) if r.get("verdict") == "fail" and not r.get("interrupted")]
    elif result.get("post_judgment_review"):
        raise ValueError("判定后改变归因必须保留 ux-judge-result.json 原文")
    failed = list({r["item_id"]: r for r in failed}.values())
    if not failed:
        return
    review = result.get("execution_review", {})
    rows = review.get("items", [])
    if not isinstance(rows, list):
        raise ValueError("execution_review.items 必须为数组")
    by_id = {r.get("item_id"): r for r in rows if isinstance(r, dict)}
    final_items = {r["item_id"]: r for r in result.get("results", [])}
    for item in failed:
        row = by_id.get(item["item_id"], {})
        final = final_items.get(item["item_id"], {})
        allowed = {"skip": ("data_insufficient",), "pass": ("false_positive",), "fail": ("confirmed_fail", "uncertain")}.get(final.get("verdict"), ())
        if final.get("verdict") not in ("fail", "skip", "pass") or row.get("decision") not in allowed or not str(row.get("reason") or "").strip():
            raise ValueError(f"{item['item_id']}: UX fail 尚未轻量复核，先核对页面、设备状态及数据条件")
        if row["decision"] == "data_insufficient":
            for field in ("requiredCondition", "observedCondition", "excludedAlternatives"):
                if not row.get(field):
                    raise ValueError(f"数据不足复核缺少 {field}，不能只凭屏幕显示数量跳过")
        evidence = row.get("evidence")
        if not isinstance(evidence, list) or not evidence:
            raise ValueError(f"{item['item_id']}: 复核缺少证据引用")
        for name in evidence:
            if not isinstance(name, str):
                raise ValueError("复核证据必须为 case 内相对路径")
            path = (folder / name).resolve()
            if not path.is_relative_to(folder.resolve()) or not path.is_file():
                raise ValueError(f"复核证据缺失或越界：{name}")


def case_terminal(root, case):
    """只读检查：采证回执或 execution_status=executed 不等于判定完成。"""
    folder = root / "cases" / case["caseId"]
    try:
        result = json.loads((folder / "result.json").read_text(encoding="utf-8-sig"))
        receipt = json.loads((folder / "execution-receipt.json").read_text(encoding="utf-8-sig"))
        if result.get("schema_version") == "ux-judge.result/v1":
            if __package__:
                from .ux_result_import import validate_result
            else:
                from ux_result_import import validate_result
            validate_result(result, case["caseId"])
            check_failure_review(folder, result)
            expected = {x if isinstance(x, str) else x.get("itemId") or x.get("id")
                        for x in case.get("detectionItems", [])}
            actual = {x["item_id"] for x in result["results"]}
            if not expected or None in expected or not expected.issubset(actual):
                return False, "判定项未齐，不能用空结果或部分判定过门禁"
            if receipt.get("status") != "executed":
                return False, "缺有效执行回执"
            # 新一轮采证后不能复用上一轮判定。
            if (folder / "result.json").stat().st_mtime_ns < receipt.get("lifecycle", {}).get("evidence_mtime_ns", (folder / "execution-receipt.json").stat().st_mtime_ns):
                return False, "判定早于本轮执行回执"
            return True, result["judgment_status"]
        execution = result.get("exec_result") or result
        statuses = {"error": ("failed", "blocked"), "env_mismatch": ("failed", "blocked"),
                    "not_executed_gated": ("skipped", "blocked")}
        status = execution.get("execution_status")
        reason = execution.get("reason") or result.get("reason")
        if status in statuses and receipt.get("status") in statuses[status] and reason and receipt.get("reason"):
            if result.get("post_judgment_review"):
                check_failure_review(folder, result)
            return True, status
        return False, "只有采证进度或缺少有效判定/明确失败与跳过记录"
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        return False, str(exc)


def next_group(root, requested=None):
    plan = json.loads((root / "execution-plan.json").read_text(encoding="utf-8-sig"))
    cases = read_cases(root)
    if plan.get("schema") != "issue-execution-plan/v1" or plan.get("caseDefinitions") != planning_fingerprints(cases):
        raise ValueError("计划与 Adapt 定义不一致或为旧计划，不能领取组")
    validate_coverage(root, cases, plan)
    if plan.get("requires_state_observation"):
        raise ValueError("设备状态尚未确认，不能领取组")
    groups = plan["groups"]
    known = {g["id"] for g in groups}
    if requested is not None and requested not in known:
        raise ValueError(f"未知组：{requested}")
    if __package__:
        from .case_lifecycle import sync_case
    else:
        from case_lifecycle import sync_case
    for case in cases:
        sync_case(root / "cases" / case["caseId"])
    by_id = {c["caseId"]: c for c in cases}
    for group in groups:
        pending = []
        for cid in group["caseIds"]:
            terminal, reason = case_terminal(root, by_id[cid])
            if not terminal:
                pending.append(dict(caseId=cid, reason=reason))
        if pending:
            if requested is not None and requested != group["id"]:
                raise ValueError(f"{group['id']} 尚未闭环，拒绝进入 {requested}；待完成：" + ", ".join(x["caseId"] for x in pending))
            return dict(status="current", group=group, pending=pending,
                        instruction="仅执行当前组，采证后完成 UX 判定/接入或记录明确终态，再领取下一组")
    pending = []
    for entry in plan.get("unavailableCases", []):
        terminal, reason = case_terminal(root, by_id[entry["caseId"]])
        if not terminal:
            pending.append(dict(caseId=entry["caseId"], reason=reason))
    if pending:
        return dict(status="pending_unavailable", group=None, pending=pending,
                    instruction="执行组已结束，仍需为缺设备目标保存真实跳过原因及最终回执")
    return dict(status="completed", group=None, pending=[])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-dir", type=Path, required=True)
    parser.add_argument("--devices", type=Path, help='{"devices":[{"sn":"...","loginState":"anonymous"}]}')
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--refresh-index", action="store_true", help="仅重建用例索引，不改变执行计划")
    modes.add_argument("--next-group", action="store_true", help="返回首个尚未闭环的组，不跨越未判定组")
    modes.add_argument("--check-group", help="进入指定组前检查所有前序组已闭环")
    args = parser.parse_args()
    try:
        args.run_dir = args.run_dir.resolve()
        if (args.run_dir.parent.name != "output" or args.run_dir.parent.parent.name != ".onemulti"
                or not args.run_dir.name.startswith("run-") or not args.run_dir.is_dir()):
            raise ValueError("--run-dir 必须使用 new_run.py 返回的被测工程 .onemulti/output/run-<时间戳> 目录，不能使用工程根 output 或 Skill 目录")
        if args.next_group or args.check_group is not None:
            print(json.dumps(next_group(args.run_dir, args.check_group), ensure_ascii=False, indent=2))
            return
        index, plan = write_artifacts(args.run_dir, args.devices, args.refresh_index)
        print(f"index: adapt={len(index['adaptTestCases'])}; "
              + ("plan unchanged" if args.refresh_index else f"groups={len(plan['groups'])}; unavailable={len(plan['unavailableCases'])}"))
    except (ValueError, OSError, KeyError, TypeError, AttributeError) as exc:
        parser.exit(2, f"error: {exc}\n")


if __name__ == "__main__":
    main()
