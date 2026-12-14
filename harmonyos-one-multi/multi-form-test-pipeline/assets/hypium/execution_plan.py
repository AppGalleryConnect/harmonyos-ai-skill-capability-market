"""生成稳定执行顺序；只规划，不自动登录、退出或清数据。"""
import argparse
import json
from pathlib import Path


def validate_start_anchor(pre):
    """校验声明的起点与前置条件；可达性在本例冷启动时实测，不提前批量验收。"""
    anchor = pre.get("startAnchor")
    if not isinstance(anchor, dict) or anchor.get("type") not in ("home", "login", "onboarding"):
        raise ValueError("起始锚点type必须为home/login/onboarding")
    available = pre.get("availableStartAnchors")
    if not isinstance(available, list) or not available or any(x not in ("home", "login", "onboarding") for x in available):
        raise ValueError("必须记录当前前置条件下可冷启动到达的availableStartAnchors")
    kind = anchor["type"]
    if pre["firstLaunch"]:
        if kind != "onboarding":
            raise ValueError("首次引导用例必须保留onboarding起点")
    elif kind == "onboarding":
        raise ValueError("普通用例应完成引导后再选择起点")
    elif "home" in available and kind != "home":
        raise ValueError("当前前置条件下可到首页，必须优先home")
    if kind not in available:
        raise ValueError("选择的起点不在实际可达集合中")
    if kind == "login" and pre["loginState"] == "loggedIn":
        raise ValueError("已登录前置条件不能使用阻塞登录页起点")
    if bool(anchor.get("key")) == bool(anchor.get("text")):
        raise ValueError("起始锚点必须为唯一key或text")
    if any(not isinstance(v, str) or not v.strip() for k,v in anchor.items() if k in ("key", "text")):
        raise ValueError("起始锚点无效")


def build_plan(cases, current_state="unknown"):
    entries = []
    seen = set()
    for case in cases:
        cid = case.get("caseId") or case.get("id")
        if not isinstance(cid, str) or not cid or cid in seen:
            raise ValueError("用例ID缺失或重复")
        seen.add(cid)
        pre = case.get("preconditions")
        if not isinstance(pre, dict) or type(pre.get("firstLaunch")) is not bool:
            raise ValueError(f"{cid}: 缺少显式firstLaunch前置条件")
        state = pre.get("loginState")
        if state not in ("any", "anonymous", "loggedIn"):
            raise ValueError(f"{cid}: 无效loginState")
        if case.get("loginState") is not None and case["loginState"] != state:
            raise ValueError(f"{cid}: 两处loginState冲突")
        try:
            validate_start_anchor(pre)
        except ValueError as exc:
            raise ValueError(f"{cid}: {exc}") from exc
        group = "firstLaunch" if pre["firstLaunch"] else state
        entries.append(dict(caseId=cid, group=group, preconditions=pre))
    if current_state not in ("firstLaunch", "anonymous", "loggedIn", "unknown"):
        raise ValueError("无效设备当前状态")
    orders = {
        "loggedIn": ["loggedIn", "any", "firstLaunch", "anonymous"],
        "anonymous": ["anonymous", "any", "firstLaunch", "loggedIn"],
        "firstLaunch": ["firstLaunch", "anonymous", "any", "loggedIn"],
    }
    if current_state == "unknown":
        # 仅供生成器校验字段；不猜测设备状态，也不发布可执行顺序。
        return dict(schema_version=2, current_state=current_state,
                    requires_state_observation=True, cases=entries)
    rank = {group: i for i, group in enumerate(orders[current_state])}
    entries.sort(key=lambda x: rank[x["group"]])
    state = current_state
    for entry in entries:
        actions = []
        group = entry["group"]
        if group == "firstLaunch":
            if state != "firstLaunch":
                actions.append(dict(type="reset_app", requires_confirmation=True,
                                    reason="恢复首次启动会丢失登录态和本地数据"))
            # 执行本例后不能假定首次启动记录仍未被消费。
            state = "onboardingConsumed"
        else:
            if state in ("firstLaunch", "onboardingConsumed"):
                actions.append(dict(type="complete_onboarding", protect_test_targets=True))
                state = "anonymous"
            if group == "loggedIn" and state != "loggedIn":
                actions.append(dict(type="request_user_login", requires_confirmation=True))
                state = "loggedIn"
            elif group == "anonymous" and state == "loggedIn":
                actions.append(dict(type="logout", requires_confirmation=True))
                state = "anonymous"
        entry["prepare_actions"] = actions
        entry["verify_state_before_case"] = True
    return dict(schema_version=2, current_state=current_state,
                requires_state_observation=False, cases=entries)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-dir", required=True)
    parser.add_argument("--current-state", required=True,
                        choices=["firstLaunch", "anonymous", "loggedIn"],
                        help="本次目标设备实测状态；未知时先观察，不能猜测")
    args = parser.parse_args()
    root = Path(args.run_dir)
    data = json.loads((root / "02-test-cases.json").read_text(encoding="utf-8"))
    cases = data if isinstance(data, list) else data.get("cases", [])
    if not cases:
        raise ValueError("没有测试用例")
    plan = build_plan(cases, current_state=args.current_state)
    target = root / "execution-plan.json"
    if target.exists():
        raise ValueError("计划已存在；请显式检查后再重建，避免改变运行中的执行顺序")
    target.write_text(json.dumps(plan, ensure_ascii=False, indent=2), encoding="utf-8")
    print(target.resolve())

if __name__ == "__main__":
    main()
