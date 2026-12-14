# -*- coding: utf-8 -*-
"""login_gate.py —— 登录态前置管理门禁（v2.2.64 引入，v2.2.70 增 login_completion 收尾状态机，v2.2.93 增 --prompt 装后登录提醒门，v2.2.98 --prompt 双向化 + --ensure/--anonymous-reset 降级手动）

动机（弹窗治理方案升维）：登录不再作为「弹窗治理问题」被动清障，而是与形态门禁
（require_form）同构的**环境前置状态**——run 默认要求已登录，未登录是显式声明的
例外（loginState=anonymous 的用例：UX-H-05 登录弹窗类 / ADAPT 登录页适配类）。
本案事故链（点收藏 → 华为帐号一键登录弹窗词表 miss「帐」字 → 静默残留阻塞）的四
环根因里，「触发时机」环由本门禁的 run 级置态消除，「词表/协议链」环由 hypium_lib
v2.2.64 登录引擎（LOGIN_ONE_TAP_RE 帐/账兼收 + protocol_check 勾选 + 确认词表
正则化）承接——本脚本就是那套三段链（勾协议 → 点一键登录 → 点确认）的编排者。

模式（互斥 + selftest）：
  --state            探测当前登录态（手动诊断）：走 trigger_steps → 树分类
                     （classify_login_state）→ LOGIN_STATE: logged_in|anonymous|
                     unknown + login-receipt.json
  --prompt           v2.2.93 装后登录提醒门（阶段 3 步骤 1.5：app_meta 安装后、
                     3-0 前执行）；**v2.2.98 双向化（用户裁决 2026-10-14 登录流
                     模型简化：登录/不登录都是用户行为，提醒门按 run 登录方向
                     提醒）**——--run-dir 扫 anonymous 用例数定方向：run 无
                     anonymous 用例（缺省方向 logged_in，行为同 v2.2.93）：探测
                     → 已登录秒过；anonymous/unknown → 提醒「请在设备上完成
                     app 登录」→ 用户确认（tty 回车/y；agent 两段式 --confirm）
                     →【确认即放行】（用户裁决 2026-10-13：确认后未登录属用户
                     自担）——撞墙用例由 per-case 登录治理帮扶（撞墙时惰性触发），
                     未成功按「未登录受阻」fail 进分母；run 含 anonymous 用例
                     （检测目标=登录墙/未登录态 UI）：已未登录 → 提示目标有效
                     秒过（无感 receipt）；已登录/unknown → 提醒「请保持未登录
                     （退出登录）」→ 确认即放行（对称自担）——anonymous 用例启动
                     探测（C 层，script_template {{LOGIN_ANON_PREFLIGHT}}）将按
                     「已登录致检测目标消失」fail 进分母，杜绝静默假绿。确认留痕
                     复测（state_at_confirm）写 receipt 供 login_wall/
                     login_state_preempted 归因对账；rc 0/2（0=通过或已确认；
                     2=非交互未确认，agent 转达后带 --confirm 重跑）。
                     时序依据（v2.2.93 穿刺实证）：顶装 install -r 保留应用数据/
                     登录态，3-0 重建重装在登录之后不丢；复位重装/bm clean 才清
                     （均在后置或显式裁决）
  --ensure           确保已登录——**v2.2.98 退出 canonical，降级为手动补态/诊断
                     命令**（撞墙批重跑前置态/治理链排查/旧 run 续跑；canonical
                     登录流=1.5 双向提醒门 + per-case 撞墙治理，见 references/
                     stage3-test-exec.md 4c）：state≠logged_in → clear_popups
                     登录治理链（协议勾选→一键登录→确认）→ 复核；仍 anonymous 且
                     method=manual → LOGIN_ASSIST 人工兜底（HYPIUM_LOGIN_ASSIST_TIMEOUT，
                     默认 60s，0=关——设备华为帐号未登录时一键登录不可用的逃生口）；
                     终态落 login-receipt.json（ok=bool），rc 0/1
  --anonymous-reset  bm clean -d 置未登录态——**v2.2.98 退出 canonical，降级为
                     手动置态工具**（canonical 匿名态=用户在 1.5 提醒门保持未登录；
                     应用数据全清——客户端造数用例禁在造数后使用，服务端造数
                     不受影响）→ rc 0/1
  --selftest         离线自检（无设备无工程）

spec（login-spec.json，随 run 归档；仅包含登录态检查所需的导航，不包含 ID 探测数据）：
  "login": {
    "method": "one_tap",                          # one_tap|manual|none（none=app 无登录能力）
    "trigger_steps": [                            # 进登录触发页；start_app 由本门禁先行执行，可省
      {"op": "click_if_text", "arg": "我的"}
    ],
    "anonymous_markers": ["登录", "登录/注册"],    # 触发页「未登录」标记文本（按钮形态，全等）
    "logged_in_anchor": {"id": "me_nickname"}     # 已登录锚点（id/key/text 任一，id=key 双认）
  }

判定语义（classify_login_state，纯函数在 hypium_lib）：匿名标记命中 → anonymous；
锚点命中 → logged_in；并存取 anonymous（保守——宁多走一次登录链不假绿）；
都无 → unknown（--ensure 下按未登录处理重走链，--state 下如实报告）。

退出码：--ensure 成功=0 失败=1（硬门禁，回 5b 修复循环）；--state 探测本身=0
（态写 stdout+receipt）；--anonymous-reset 按 hdc 退出码；无 login 节或
method=none → LOGIN_NOT_APPLICABLE rc=0（app 无登录能力，前置跳过留痕）。
"""

import argparse
import json
import os
import subprocess
import sys
import time
from datetime import datetime

from hypium import BY
from hypium_lib import (HypiumCaseRunner, NavigationLost, classify_login_state,
                        iter_tree_nodes, scan_popup_actions,
                        LOGIN_ONE_TAP_RE, LOGIN_ACCOUNT_ROW_RE,
                        LOGIN_MANUAL_SIGNAL_RE)

# GBK 控制台自愈（v2.2.22 D2 同源）
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

LOGIN_METHODS = ("one_tap", "manual", "none")
LOGIN_NAV_OPS = ("start_app", "click_if_text", "click_sibling_image",
                 "guard_gone", "guard_appear", "wait", "press_back")


def _apply_login_step(runner: HypiumCaseRunner, step: dict) -> bool:
    """执行登录态检查所需的导航步骤，不依赖 ID 探测工具。"""
    op, arg = step.get("op"), step.get("arg")
    if op == "start_app":
        return bool(runner.start_app(wait_sec=5))
    if op == "click_if_text":
        return runner.click_if_exist(BY.text(str(arg)))
    if op == "click_sibling_image":
        return runner.click_sibling_image(str(arg))
    if op == "guard_gone":
        return runner.guard_navigation(gone_texts=(str(arg),), where=f"login 离开[{arg}]")
    if op == "guard_appear":
        return runner.guard_navigation(appear_texts=(str(arg),), where=f"login 抵达[{arg}]")
    if op == "wait":
        runner.driver.wait(int(arg))
        return True
    if op == "press_back":
        runner.press_back()
        return True
    raise ValueError(f"未注册 login 导航操作: {op}")


def load_login_spec(path: str):
    """读 login-spec.json 的可选 login 节。返回 (login 节 dict, 0) 或 (None, 0)。

    login 节缺席/缺 method → (None, n)（app 无登录能力，LOGIN_NOT_APPLICABLE 路径）；
    有 method 但结构非法 → ValueError（坏 spec 零成本前置失败，不上真机烧轮次）。"""
    with open(path, encoding="utf-8-sig") as f:
        spec = json.load(f)
    if not isinstance(spec, dict):
        raise ValueError("login-spec.json 须为对象")
    login = spec.get("login")
    n_pages = len(spec.get("pages") or [])
    if login is None:
        return None, n_pages
    if not isinstance(login, dict) or login.get("method") not in LOGIN_METHODS:
        raise ValueError("login.method 须 ∈ %s" % (LOGIN_METHODS,))
    if login["method"] == "none":
        return login, n_pages
    steps = login.get("trigger_steps")
    if not isinstance(steps, list) or not steps:
        raise ValueError("login.trigger_steps 须为非空 [{op, arg}]（进登录触发页的导航）")
    for i, st in enumerate(steps):
        if not isinstance(st, dict) or st.get("op") not in LOGIN_NAV_OPS:
            raise ValueError("login.trigger_steps[%d] 非法（op ∈ %s）: %r" % (i, LOGIN_NAV_OPS, st))
    if not isinstance(login.get("anonymous_markers"), list) or not login["anonymous_markers"]:
        raise ValueError("login.anonymous_markers 须为非空文本列表（未登录标记按钮文本，全等匹配）")
    anchor = login.get("logged_in_anchor")
    if not isinstance(anchor, dict) or not (anchor.get("id") or anchor.get("key")
                                            or anchor.get("text")):
        raise ValueError("login.logged_in_anchor 须含 id/key/text 至少其一（已登录锚点）")
    return login, n_pages


def _make_runner(args, login) -> HypiumCaseRunner:
    """构造 runner：auto_clear_popups=False（治理由 --ensure 显式编排）+ 登录类
    治理默认开（三段链就是本门禁的执行部件）。"""
    if not os.path.isfile(args.meta):
        sys.exit("LOGIN_GATE_FAIL: 找不到 %s——先跑 app_meta.py 落 app-meta.json" % args.meta)
    with open(args.meta, encoding="utf-8") as f:
        meta = json.load(f)
    for k in ("package", "ability"):
        if not meta.get(k):
            sys.exit("LOGIN_GATE_FAIL: %s 缺 %s" % (args.meta, k))
    os.makedirs(args.workdir, exist_ok=True)
    return HypiumCaseRunner(args.sn, args.workdir, meta["package"], meta["ability"],
                            auto_clear_popups=False)


def _login_panel_ready(root: dict, login: dict) -> bool:
    """登录面板渲染稳定判据（纯函数，离线可测）：树上出现一键登录词 / 掩码账号行 /
    手动登录信号 / spec 匿名标记 / 已登录锚点文本 任一即视为稳——Account Kit
    组件冷启异步挂载，半渲染快照是 ensure 误判的第一因（run-20261009-171131
    实证：18:46 扫描按钮空文本 → 误判不可用，18:54 同一面板已完整渲染）。"""
    markers = set(login.get("anonymous_markers") or ())
    anchor = login.get("logged_in_anchor") or {}
    a_texts = {anchor["text"]} if anchor.get("text") else set()
    for node, _parent in iter_tree_nodes(root):
        a = node.get("attributes") or {}
        text = (a.get("text") or "").strip()
        if not text:
            continue
        if LOGIN_ONE_TAP_RE.match(text) or LOGIN_ACCOUNT_ROW_RE.search(text) \
                or LOGIN_MANUAL_SIGNAL_RE.search(text) or text in markers \
                or text in a_texts:
            return True
    return False


def _walk_trigger(runner: HypiumCaseRunner, login: dict, settle_s: float = 15.0):
    """执行 trigger_steps 并 dump 树（v2.2.70 竞态修复：固定 wait 2s → 轮询稳态）。

    Account Kit 登录面板异步挂载 >2s（冷启首次拉系统账号组件尤甚），固定等待
    的快照可能半渲染（按钮空文本/号码占位）→ classify 误判。改轮询：每 2s
    dump，_login_panel_ready 命中即返；settle_s 用尽返最后一棵树（如实供
    classify，unknown 路径由 --ensure 链承接）。"""
    for st in login["trigger_steps"]:
        _apply_login_step(runner, st)
    deadline = time.time() + settle_s
    root = None
    while time.time() < deadline:
        time.sleep(2)
        root = runner.dump_tree()
        if _login_panel_ready(root, login):
            return root
    return root if root is not None else runner.dump_tree()


def _run_anonymous_case_count(run_dir) -> int:
    """v2.2.98 双向提醒（A 层）：run 含 loginState=anonymous 的检测用例数。

    扫描顺序：cases/*/case.json（实际执行产物；扇出实例 @wide/@std 与 base
    同 loginState，只数 base 防虚胀）→ 无 cases/ 时回退 02-test-cases.json
    （uxHealthTestCases/adaptTestCases 的 loginState 字段）。run_dir 缺失/
    目录不存在/读取失败 → 0（缺省方向=logged_in，兼容无 --run-dir 的旧调用
    与 selftest Namespace）。"""
    if not run_dir or not os.path.isdir(str(run_dir)):
        return 0
    cdir = os.path.join(str(run_dir), "cases")
    if os.path.isdir(cdir):
        n = 0
        for name in os.listdir(cdir):
            if "@" in name:  # 扇出实例与 base 同 loginState，只数 base
                continue
            cj = os.path.join(cdir, name, "case.json")
            try:
                with open(cj, encoding="utf-8") as f:
                    if str(json.load(f).get("loginState", "loggedIn")).lower() \
                            == "anonymous":
                        n += 1
            except (OSError, json.JSONDecodeError):
                continue
        return n
    p2 = os.path.join(str(run_dir), "02-test-cases.json")
    try:
        with open(p2, encoding="utf-8") as f:
            cases = json.load(f)
        return sum(1 for group in ("uxHealthTestCases", "adaptTestCases")
                   for c in cases.get(group) or []
                   if str(c.get("loginState", "loggedIn")).lower() == "anonymous")
    except (OSError, json.JSONDecodeError, AttributeError):
        return 0


def _write_receipt(workdir: str, payload: dict) -> str:
    payload.setdefault("generated_at", datetime.now().isoformat(timespec="seconds"))
    out = os.path.join(workdir, "login-receipt.json")
    os.makedirs(workdir, exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    return out


def _assist_manual(runner: HypiumCaseRunner, login: dict, timeout_s: float) -> bool:
    """LOGIN_ASSIST 人工兜底（v2.2.70 混合模式：人点一下，剩下全自动）：
    提示操作者完成不可自动段（点一键登录——Account Kit 反注入时 / 输验证码），
    轮询期间系统授权页、提示弹窗、协议勾选由本门禁自动接管（每 3s dump，
    授权链动作优先处置，人工正操作时不重走 trigger_steps 防干扰）；
    classify=logged_in 即成功。超时返回 False 如实留痕——登录态前置失败走
    5b 修复循环，不静默。"""
    if timeout_s <= 0:
        print("LOGIN_ASSIST_DISABLED: 人工辅助关闭（HYPIUM_LOGIN_ASSIST_TIMEOUT=0），如实失败")
        return False
    print("LOGIN_ASSIST: 请在设备上手动完成登录（点一下「华为账号一键登录」或输验证码"
          "——后续系统授权/提示弹窗由本门禁自动接管），超时 %gs" % timeout_s)
    deadline = time.time() + timeout_s
    n_auto = 0
    while time.time() < deadline:
        time.sleep(3)
        try:
            root = runner.dump_tree()
            # 授权链轻接管：人工点完一键登录后弹出的系统授权页/提示弹窗自动处置
            w, h = runner.driver.get_display_size()
            acts = scan_popup_actions(root, w, h, logging_in=True)
            autos = [a for a in acts if a.get("subkind") != "manual_signal"]
            if autos:
                a0 = autos[0]
                print("LOGIN_ASSIST_AUTO: 自动接管 %r（%s/%s）"
                      % (a0["text"] or a0["key"], a0["kind"], a0.get("subkind")))
                runner._click_popup_action(a0)
                n_auto += 1
                continue
            if classify_login_state(root, login["anonymous_markers"],
                                    login.get("logged_in_anchor")) == "logged_in":
                print("LOGIN_ASSIST_DONE: 登录完成（人工；本门禁自动接管 %d 步）" % n_auto)
                return True
        except Exception:
            pass  # 轮询期导航/dump 失败容忍，下一轮重试
    print("LOGIN_ASSIST_TIMEOUT: %gs 内人工未完成登录（本门禁自动接管 %d 步）"
          % (timeout_s, n_auto))
    return False


def _assist_timeout_s() -> float:
    raw = os.environ.get("HYPIUM_LOGIN_ASSIST_TIMEOUT", "60").strip()
    try:
        return float(raw) if raw else 0.0
    except ValueError:
        return 60.0


def run_state(args) -> int:
    login, _ = load_login_spec(args.spec)
    if login is None or login["method"] == "none":
        receipt = _write_receipt(args.workdir, {"mode": "state", "applicable": False})
        print("LOGIN_NOT_APPLICABLE: spec 无 login 节/method=none → %s" % receipt)
        return 0
    runner = _make_runner(args, login)
    try:
        runner.start_app(wait_sec=5)
        root = _walk_trigger(runner, login)
        state = classify_login_state(root, login["anonymous_markers"],
                                      login.get("logged_in_anchor"))
    finally:
        runner.close()
    receipt = _write_receipt(args.workdir, {"mode": "state", "applicable": True,
                                             "state": state, "device_sn": args.sn})
    print("LOGIN_STATE: %s → %s" % (state, receipt))
    return 0


def run_prompt(args) -> int:
    """v2.2.93 装后登录提醒门（阶段 3 步骤 1.5：app_meta 安装后、3-0 前执行）；
    v2.2.98 双向化——用户裁决 2026-10-14「登录流模型简化」：登录/不登录都是
    用户行为，提醒门按 run 的登录方向提醒。

    目的：登录发生在 3-0 重建重装**之前**——顶装（install -r）保留应用数据
    （v2.2.93 穿刺实证：华为用户/隐私同意/引导跳过全保留），登录一次全程
    受用；复位重装/bm clean 才会清（canonical 时序里都在本门之后或显式裁决）。

    方向判定（v2.2.98 A 层）：--run-dir 扫 anonymous 用例数——run 无 anonymous
    用例（缺省）方向=logged_in（v2.2.93 行为不变）；run 含 anonymous 用例方向
    =anonymous（检测目标=登录墙/未登录态 UI，保持未登录目标才有效）。

    流程（按方向）：
      logged_in 方向：已登录秒过（无感）；anonymous/unknown → 控制台提醒用户
        在设备上完成登录 → 用户确认（tty 回车/y；agent 会话两段式 --confirm）
        →【确认即放行】（用户裁决 2026-10-13：确认后未登录属用户自担行为）——
        撞墙用例由 per-case 登录治理帮扶（撞墙时惰性触发），未成功按「未登录
        受阻」fail 进分母。
      anonymous 方向：已未登录 → 提示 N 条 anonymous 检测用例目标有效，秒过
        （无感 receipt）；已登录/unknown → 提醒「请保持未登录（退出登录）」→
        用户确认 → 确认即放行（对称自担）——anonymous 用例启动探测（C 层，
        script_template {{LOGIN_ANON_PREFLIGHT}}）将按「已登录致检测目标消失」
        fail 进分母，杜绝静默假绿。
    确认时留痕复测一次（state_at_confirm）写 receipt，供下游 login_wall/
    login_state_preempted 归因对账（advice 引用），不阻断。rc：0=通过/已确认；
    2=非交互未确认（agent 应向用户转达提醒，确认后带 --confirm 重跑）。"""
    login, _ = load_login_spec(args.spec)
    if login is None or login["method"] == "none":
        receipt = _write_receipt(args.workdir, {"mode": "prompt", "applicable": False})
        print("LOGIN_NOT_APPLICABLE: spec 无 login 节/method=none → %s（无登录能力，"
              "跳过装后提醒）" % receipt)
        return 0
    bundle = None
    try:
        with open(args.meta, encoding="utf-8") as f:
            bundle = json.load(f).get("package")
    except (OSError, json.JSONDecodeError):
        pass  # 展示用 best-effort，不阻断
    # v2.2.98 A 层：方向判定（getattr 防 selftest Namespace 等无属性调用方）
    anon_n = _run_anonymous_case_count(getattr(args, "run_dir", None))
    has_anon = anon_n > 0
    runner = _make_runner(args, login)
    try:
        runner.start_app(wait_sec=5)

        def _probe():
            return classify_login_state(_walk_trigger(runner, login),
                                        login["anonymous_markers"],
                                        login.get("logged_in_anchor"))

        state = _probe()
        if not has_anon and state == "logged_in":
            receipt = _write_receipt(args.workdir, {
                "mode": "prompt", "applicable": True, "device_sn": args.sn,
                "direction": "logged_in", "state": "logged_in",
                "confirmed_by": "auto"})
            print("LOGIN_PROMPT_OK: 已登录（无需提醒，秒过）→ %s" % receipt)
            return 0
        if has_anon and state == "anonymous":
            receipt = _write_receipt(args.workdir, {
                "mode": "prompt", "applicable": True, "device_sn": args.sn,
                "direction": "anonymous", "anonymous_cases": anon_n,
                "state": "anonymous", "confirmed_by": "auto"})
            print("LOGIN_PROMPT_OK: 已处于未登录态——%d 条 anonymous 检测用例目标"
                  "有效（保持此态执行，秒过）→ %s" % (anon_n, receipt))
            return 0
        print("=" * 68)
        if has_anon:
            # v2.2.98 反向提醒（anonymous 方向：检测目标=登录墙/未登录态 UI）
            print("LOGIN_PROMPT: 设备 %s 当前探测态=%s，但本 run 含 %d 条 anonymous"
                  " 检测用例（bundle=%s）"
                  % (args.sn, state, anon_n, bundle or "见 app-meta.json"))
            print("  · 检测目标=登录墙/未登录态 UI——已登录会让这些目标消失")
            print("  · 请在设备上**退出登录（保持未登录）**后确认继续")
            print("  · 不退出也可继续（确认即放行，您的裁决）——anonymous 用例启动"
                  "探测将按「已登录致检测目标消失」计 fail 进通过率分母（报告"
                  "显式归因）")
        else:
            print("LOGIN_PROMPT: 请在设备 %s 上完成 app 登录（bundle=%s）"
                  % (args.sn, bundle or "见 app-meta.json"))
            print("  · 登录是后续用例的前置；装后立即登录一次，3-0 重建重装（顶装）"
                  "登录态保留（v2.2.93 穿刺实证），全程受用")
            print("  · 不登录也可继续（确认即放行，您的裁决）——但登录墙阻挡的用例"
                  "将按「未登录受阻」计 fail 进通过率分母（报告显式归因）")
        confirmed = bool(getattr(args, "confirm", False))
        if not confirmed:
            try:
                if sys.stdin and sys.stdin.isatty():
                    ans = input("完成后回车或输 y 确认继续 [y/N]: ").strip().lower()
                    confirmed = ans in ("", "y", "yes")
            except EOFError:
                confirmed = False  # 伪 tty/管道 → 走 agent 两段式
        if not confirmed:
            print("LOGIN_PROMPT_WAITING: 未获确认——agent 会话请向用户转达上述"
                  "提醒，用户确认后带 --confirm 重跑本门（两段式，v2.2.93）")
            return 2
        state2 = _probe()  # 留痕复测（不阻断：确认即放行，用户自担）
        receipt = _write_receipt(args.workdir, {
            "mode": "prompt", "applicable": True, "device_sn": args.sn,
            "direction": "anonymous" if has_anon else "logged_in",
            "anonymous_cases": anon_n,
            "state_at_confirm": state2, "confirmed_by": "user",
            "note": "确认即放行（用户自担）；state_at_confirm 仅留痕，供 "
                    "login_wall/login_state_preempted 归因（fail·计入分母）对账"})
        print("LOGIN_PROMPT_CONFIRMED: 确认即放行（state_at_confirm=%s，用户自担）"
              "→ %s" % (state2, receipt))
        return 0
    finally:
        runner.close()


def run_ensure(args) -> int:
    login, _ = load_login_spec(args.spec)
    if login is None or login["method"] == "none":
        receipt = _write_receipt(args.workdir, {"mode": "ensure", "applicable": False})
        print("LOGIN_NOT_APPLICABLE: app 无登录能力（spec 无 login 节/method=none）"
              " → %s（loggedIn 声明的用例按无登录依赖处理）" % receipt)
        return 0
    runner = _make_runner(args, login)
    result = {"mode": "ensure", "applicable": True, "device_sn": args.sn,
              "method": login["method"], "ok": False, "state": "unknown"}
    try:
        runner.start_app(wait_sec=5)
        # ① 现场探测：已登录直接收（幂等，重复 --ensure 零成本）
        state = classify_login_state(_walk_trigger(runner, login),
                                     login["anonymous_markers"],
                                     login.get("logged_in_anchor"))
        if state != "logged_in":
            # ② 三段链+收尾状态机（v2.2.70 login_completion）：clear_popups 登录治理
            #    （protocol_check 勾选 → one_tap → 确认链），点过 one_tap 后进入
            #    LOGGING_IN——授权链/提示确认/账号行词表激活，不论后续出现什么
            #    页面都处置到底；轮间 1.5s 等待链式弹窗；up to 8 轮容纳确认链长度
            runner.clear_popups(max_rounds=8, login_completion=True)
            state = classify_login_state(_walk_trigger(runner, login),
                                         login["anonymous_markers"],
                                         login.get("logged_in_anchor"))
        assist_used = False
        if state != "logged_in":
            # ③ 人工兜底（LOGIN_ASSIST 混合模式）——v2.2.70 起不限于 method=manual：
            #    一键登录被 Account Kit 反注入卡死（ONE_TAP_STUCK）或验证码/密码页
            #    等不可自动端点，人只点一下/输一次码，系统授权链由轮询自动接管
            #    （HYPIUM_LOGIN_ASSIST_TIMEOUT，默认 60s，0=关）
            assist_used = _assist_manual(runner, login, _assist_timeout_s())
            if assist_used:
                state = classify_login_state(_walk_trigger(runner, login),
                                             login["anonymous_markers"],
                                             login.get("logged_in_anchor"))
        result["state"] = state
        result["ok"] = state == "logged_in"
        result["completion"] = {
            "login_completion": True,
            "login_tapped": getattr(runner, "last_login_tapped", False),
            "one_tap_stuck": getattr(runner, "last_login_stuck", False),
            # v2.2.91 一键登录弹窗探索明细（取消→确定交替 ×4 + 登录态验证，
            # 每次尝试的所点键/前后面板弹窗态/结论——审计 receipt 可复盘）
            "login_explore": getattr(runner, "last_login_explore", None),
            "assist_used": assist_used,
        }
    finally:
        runner.close()
    receipt = _write_receipt(args.workdir, result)
    if result["ok"]:
        print("LOGIN_ENSURED: 已登录（%s）→ %s" % (login["method"], receipt))
        return 0
    print("LOGIN_ENSURE_FAIL: 登录态未达成（state=%s）——查 %s/ popups 与 LOGIN_WALL "
          "事件；设备华为帐号未登录走 LOGIN_ASSIST 人工兜底（HYPIUM_LOGIN_ASSIST_TIMEOUT）"
          % (state, args.workdir))
    return 1


def run_anonymous_reset(args) -> int:
    login, _ = load_login_spec(args.spec)
    with open(args.meta, encoding="utf-8") as f:
        bundle = json.load(f).get("package")
    if not bundle:
        sys.exit("LOGIN_GATE_FAIL: %s 缺 package" % args.meta)
    cmd = ["hdc", "-t", args.sn, "shell", "bm", "clean", "-n", bundle, "-d"]
    print("ANON_RESET: %s（应用数据全清=未登录态；客户端造数用例禁排匿名批）" % " ".join(cmd))
    rc = subprocess.call(cmd)
    receipt = _write_receipt(args.workdir, {"mode": "anonymous_reset", "device_sn": args.sn,
                                            "bundle": bundle, "ok": rc == 0})
    print("ANON_RESET_%s → %s" % ("OK" if rc == 0 else "FAIL", receipt))
    return rc


def run_selftest() -> int:
    """离线自检：login 节结构校验（合法/缺席/非法三路）+ classify_login_state 集成。"""
    failures = []

    def check(name, cond):
        if not cond:
            failures.append(name)
        print("  [%s] %s" % ("ok" if cond else "FAIL", name))

    import tempfile
    with tempfile.TemporaryDirectory() as td:
        sp = os.path.join(td, "login-spec.json")
        with open(sp, "w", encoding="utf-8") as f:
            json.dump({"pages": [], "login": {
                "method": "one_tap",
                "trigger_steps": [{"op": "click_if_text", "arg": "我的"}],
                "anonymous_markers": ["登录", "登录/注册"],
                "logged_in_anchor": {"id": "me_nickname"}}}, f)
        try:
            login, _ = load_login_spec(sp)
            check("合法 login 节通过", login is not None and login["method"] == "one_tap")
        except ValueError as e:
            check("合法 login 节通过（意外失败: %s）" % e, False)
        with open(sp, "w", encoding="utf-8") as f:
            json.dump({"pages": []}, f)
        try:
            login, _ = load_login_spec(sp)
            check("无 login 节 → NOT_APPLICABLE", login is None)
        except ValueError as e:
            check("无 login 节 → NOT_APPLICABLE（意外失败: %s）" % e, False)
        with open(sp, "w", encoding="utf-8") as f:
            json.dump({"pages": [], "login": {"method": "one_tap",
                                              "trigger_steps": [{"op": "swipe_up"}]}}, f)
        try:
            load_login_spec(sp)
            check("非法 op 被拦", False)
        except ValueError:
            check("非法 op 被拦", True)

    def node(text="", bid=""):
        a = {"type": "Text", "bounds": "[50,100][400,180]"}
        if text:
            a["text"] = text
        if bid:
            a["id"] = bid
        return {"attributes": a, "children": []}

    root = {"attributes": {"type": "Page"}, "children": [node("运动达人_42", "me_nickname")]}
    check("classify 集成：锚点命中", classify_login_state(
        root, ["登录"], {"id": "me_nickname"}) == "logged_in")
    root_anon = {"attributes": {"type": "Page"},
                 "children": [node("登录/注册"), node("", "me_settings")]}
    check("classify 集成：匿名标记", classify_login_state(
        root_anon, ["登录", "登录/注册"], {"id": "me_nickname"}) == "anonymous")

    # v2.2.70 登录收尾状态机：授权链词表 / 掩码账号行 / 面板稳态判据
    from hypium_lib import (LOGIN_AUTH_CHAIN_RE, LOGIN_ACCOUNT_ROW_RE as ACCT_RE)
    for w_ in ("确认", "确定", "好的", "好", "知道了", "我知道了", "明白了", "OK",
               "同意并继续", "继续", "允许", "始终允许", "仅在使用中允许"):
        if not LOGIN_AUTH_CHAIN_RE.match(w_):
            check("授权链词表命中 %r" % w_, False)
            break
    else:
        check("授权链词表命中（确认/好的/知道了/同意并继续/允许…）", True)
    for w_ in ("不同意", "取消", "暂不", "退出", "继续购物", "确定删除吗"):
        if LOGIN_AUTH_CHAIN_RE.match(w_):
            check("授权链词表排除 %r" % w_, False)
            break
    else:
        check("授权链词表排除（不同意/取消/继续购物等）", True)
    check("掩码账号行正则", bool(ACCT_RE.search("177******96"))
          and not ACCT_RE.search("验证码"))

    login = {"method": "one_tap",
             "trigger_steps": [{"op": "click_if_text", "arg": "我的"}],
             "anonymous_markers": ["去登录"],
             "logged_in_anchor": {"text": "意见反馈"}}
    root_half = {"attributes": {}, "children": [node("华为账号绑定号码")]}
    check("panel_ready：半渲染（占位无按钮/掩码）不稳", not _login_panel_ready(root_half, login))
    root_full = {"attributes": {}, "children": [node("华为账号一键登录")]}
    check("panel_ready：one_tap 词即稳", _login_panel_ready(root_full, login))
    root_acct = {"attributes": {}, "children": [node("177******96")]}
    check("panel_ready：掩码行即稳", _login_panel_ready(root_acct, login))
    root_anon2 = {"attributes": {}, "children": [node("去登录")]}
    check("panel_ready：匿名标记即稳", _login_panel_ready(root_anon2, login))

    def btn_node(text, b="[50,100][400,180]"):
        return {"attributes": {"type": "Button", "text": text, "bounds": b}, "children": []}

    W, H = 2224, 2496
    tree_ok = {"attributes": {"type": "Page"},
               "children": [btn_node("同意并继续"), btn_node("知道了")]}
    acts = scan_popup_actions(tree_ok, W, H, logging_in=True)
    check("scan 收尾语境：授权/提示确认均产出可点动作（PERMISSION/AD 词表兼收）",
          len(acts) >= 2 and all(a["kind"] in ("login", "permission", "ad") for a in acts))
    tree_pure = {"attributes": {"type": "Page"},
                 "children": [btn_node("确定"), btn_node("好的"), btn_node("OK")]}
    acts_pure = scan_popup_actions(tree_pure, W, H, logging_in=True)
    check("scan 收尾语境：纯 auth_chain 词（确定/好的/OK）产出动作",
          len([a for a in acts_pure if a.get("subkind") == "auth_chain"]) == 3)
    acts_off = scan_popup_actions(tree_pure, W, H, logging_in=False)
    check("scan 默认语境：授权链词表不激活（提示确认类零动作）",
          not any(a.get("subkind") == "auth_chain" for a in acts_off))
    tree_acct = {"attributes": {"type": "Page"},
                 "children": [{"attributes": {"type": "Text", "text": "177******96",
                                              "bounds": "[50,100][400,180]"}, "children": []}]}
    acts_row = scan_popup_actions(tree_acct, W, H, logging_in=True)
    check("scan 收尾语境：掩码账号行产出 account_row",
          any(a.get("subkind") == "account_row" for a in acts_row))

    # v2.2.93 装后登录提醒门：不适用路（无 login 节）+ receipt 契约
    import argparse as _ap
    import tempfile as _tf
    with _tf.TemporaryDirectory() as td2:
        sp2 = os.path.join(td2, "login-spec.json")
        with open(sp2, "w", encoding="utf-8") as f:
            json.dump({"pages": []}, f)
        a2 = _ap.Namespace(spec=sp2, sn="FAKE", confirm=False, run_dir=None,
                           meta=os.path.join(td2, "app-meta.json"),
                           workdir=os.path.join(td2, "lg"))
        rc = run_prompt(a2)
        rj = os.path.join(a2.workdir, "login-receipt.json")
        with open(rj, encoding="utf-8") as f:
            rec = json.load(f)
        check("prompt 不适用路：rc=0 + mode=prompt + applicable=False",
              rc == 0 and rec.get("mode") == "prompt"
              and rec.get("applicable") is False)

    # v2.2.98 双向提醒（A 层）：--run-dir anonymous 用例计数（纯文件系统，离线可测）
    with _tf.TemporaryDirectory() as td3:
        check("anon 计数：run_dir 缺失/不存在 → 0（缺省方向=logged_in）",
              _run_anonymous_case_count(None) == 0
              and _run_anonymous_case_count("") == 0
              and _run_anonymous_case_count(os.path.join(td3, "nope")) == 0)
        cd = os.path.join(td3, "cases")
        for cid, ls in (("A-01", "anonymous"), ("A-01@wide", "anonymous"),
                        ("B-02", "loggedIn")):
            os.makedirs(os.path.join(cd, cid), exist_ok=True)
            with open(os.path.join(cd, cid, "case.json"), "w",
                      encoding="utf-8") as f:
                json.dump({"loginState": ls}, f)
        check("anon 计数：cases/ 扫描（@扇出实例只数 base）→ 1",
              _run_anonymous_case_count(td3) == 1)
        td4 = os.path.join(td3, "run2")
        os.makedirs(td4, exist_ok=True)
        with open(os.path.join(td4, "02-test-cases.json"), "w",
                  encoding="utf-8") as f:
            json.dump({"uxHealthTestCases": [{"loginState": "anonymous"},
                                             {"loginState": "loggedIn"}],
                       "adaptTestCases": [{"loginState": "anonymous"}]}, f)
        check("anon 计数：无 cases/ 回退 02-test-cases.json → 2",
              _run_anonymous_case_count(td4) == 2)

    if failures:
        print("SELFTEST_FAIL: %d 项未过: %s" % (len(failures), failures))
        return 1
    print("SELFTEST_OK: 全部离线断言通过")
    return 0


def run_pre_exec(args) -> int:
    """v2.2.77 执行前登录检查（用户裁决入口）。

    流程：探测登录态 → 已登录=OK 跳过 / 未登录=提示三选：
      manual：等用户在设备上手动登录（轮询 120s），复核后落 receipt
      mock  ：AI 走 mock 登录链（clear_popups login_completion + recover_app 兜底）
      skip  ：标记 loginState=skip——生成 login-skip-list.json（哪些用例因登录不可达而跳过）
    产出 login-pre-exec.json（choice/state/receipt_path/skip_list_path）
    """
    import time as _t
    if not args.sn:
        print("LOGIN_PRE_EXEC_FAIL: --pre-exec 需要 --sn")
        return 1
    login, _n = load_login_spec(args.spec) if args.spec else (None, 0)
    login = login or {}
    runner = _make_runner(args, login)
    out = os.path.join(args.workdir, "login-pre-exec.json")
    result = {"sn": args.sn, "timestamp": _t.strftime("%Y-%m-%dT%H:%M:%S"),
              "choice": None, "state": None, "skip_list": None}
    try:
        # 探测
        root = _walk_trigger(runner, login, settle_s=10) if login else runner.dump_tree()
        state = classify_login_state(root, login.get("anonymous_markers", []),
                                      login.get("logged_in_anchor"))
        result["state"] = state
        print(f"LOGIN_PRE_EXEC: 当前登录态 = {state}")
        if state == "logged_in":
            result["choice"] = "already_logged_in"
            print("  ✅ 已登录，无需处理")
            json.dump(result, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
            return 0
        # 未登录——三选
        choice = args.login_choice
        if choice is None:
            print("  ⚠️ 应用需要登录但当前未登录。请选择：")
            print("    1. manual —— 在设备上手动完成登录，AI 等待 120s 后复核")
            print("    2. mock   —— AI 走 mock 登录链（一键登录→模拟确认）")
            print("    3. skip   —— 跳过登录相关页面检测（这些用例标记 skip 不进分母）")
            print("  使用 --login-choice manual|mock|skip 指定")
            result["choice"] = "pending_user_choice"
            json.dump(result, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
            return 1
        result["choice"] = choice
        if choice == "manual":
            print("  ⏳ 等待手动登录（120s 轮询）——请在设备上完成登录操作…")
            deadline = _t.time() + 120
            while _t.time() < deadline:
                _t.sleep(5)
                root = _walk_trigger(runner, login, settle_s=3) if login else runner.dump_tree()
                state = classify_login_state(root, login.get("anonymous_markers", []),
                                              login.get("logged_in_anchor"))
                if state == "logged_in":
                    result["state"] = "logged_in"
                    rp = _write_receipt(args.workdir, {"ok": True, "method": "manual"})
                    result["receipt_path"] = rp
                    print("  ✅ 手动登录确认成功")
                    json.dump(result, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
                    return 0
            result["state"] = "timeout"
            print("  ❌ 120s 内未检测到登录态——考虑 mock 或 skip")
            json.dump(result, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
            return 1
        elif choice == "mock":
            print("  🔐 尝试 mock 登录（一键登录→模拟确认→recover_app 兜底）…")
            # 走 clear_popups login_completion 链
            try:
                clicks = runner.clear_popups(login_completion=True)
                _t.sleep(3)
                root = runner.dump_tree()
                state = classify_login_state(root, login.get("anonymous_markers", []),
                                              login.get("logged_in_anchor"))
                if state != "logged_in":
                    # recover 兜底一次
                    if runner.recover_app():
                        root = runner.dump_tree()
                        state = classify_login_state(root, login.get("anonymous_markers", []),
                                                      login.get("logged_in_anchor"))
                result["state"] = state
                if state == "logged_in":
                    rp = _write_receipt(args.workdir, {"ok": True, "method": "mock"})
                    result["receipt_path"] = rp
                    print("  ✅ mock 登录成功")
                    json.dump(result, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
                    return 0
                else:
                    print(f"  ⚠️ mock 登录后态={state}——建议 skip 或手动")
                    json.dump(result, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
                    return 1
            except Exception as e:
                result["error"] = str(e)
                print(f"  ❌ mock 登录异常: {e}——recover_app 尝试…")
                try:
                    runner.recover_app()
                except Exception:
                    pass
                json.dump(result, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
                return 1
        elif choice == "skip":
            # 生成跳过清单
            import glob
            skip_list = []
            for cj in glob.glob(os.path.join(args.run_dir or ".", "cases", "*", "case.json")):
                with open(cj, encoding="utf-8") as f:
                    c = json.load(f)
                ds = c.get("dataState", "") or ""
                if "需登录" in ds or c.get("loginState") in ("loggedIn",):
                    skip_list.append(c["caseId"])
            result["skip_list"] = skip_list
            sp = os.path.join(args.workdir, "login-skip-list.json")
            json.dump(skip_list, open(sp, "w"))
            result["skip_list_path"] = sp
            print(f"  ✅ 标记 {len(skip_list)} 例登录相关用例为 skip（清单: {sp}）")
            json.dump(result, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
            return 0
        return 1
    finally:
        runner.close()


def main():
    ap = argparse.ArgumentParser(
        description="登录态前置管理门禁（state/ensure/prompt/pre-exec/anonymous-reset）")
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--state", action="store_true",
                      help="探测当前登录态 → LOGIN_STATE + login-receipt.json")
    mode.add_argument("--ensure", action="store_true",
                      help="确保已登录（三段链 + LOGIN_ASSIST 兜底）→ rc 0/1 硬门禁")
    mode.add_argument("--prompt", action="store_true",
                      help="v2.2.93 装后登录提醒门（阶段 3 步骤 1.5，app_meta 后/"
                           "3-0 前）：探测→anonymous 提醒用户登录→确认即放行"
                           "（用户自担）→ receipt 留 state_at_confirm；rc 0/2")
    mode.add_argument("--pre-exec", action="store_true",
                      help="v2.2.77 执行前登录检查：探测登录态→已登录跳过/未登录提示用户"
                           "选择（手动登录/mock登录/跳过登录页检测）→产出 login-pre-exec.json")
    mode.add_argument("--anonymous-reset", action="store_true",
                      help="bm clean -d 置未登录态（anonymous 用例批前置）")
    mode.add_argument("--selftest", action="store_true", help="离线自检（无设备无工程）")
    ap.add_argument("--spec", default="login-spec.json",
                    help="login-spec.json（登录态检查配置；默认 ./login-spec.json）")
    ap.add_argument("--sn", default=None, help="设备 SN（state/ensure/prompt/pre-exec/anonymous-reset 必填）")
    ap.add_argument("--confirm", action="store_true",
                    help="配合 --prompt：非交互确认（agent 两段式第二段——用户确认后）")
    ap.add_argument("--login-choice", default=None, choices=["manual","mock","skip"],
                    help="配合 --pre-exec：manual=等120s手动登录复核；mock=AI mock 链；skip=标记登录用例跳过")
    ap.add_argument("--run-dir", default=None, help="run 根目录（--prompt v2.2.98 双向提醒：扫描 anonymous 用例数定提醒方向；--pre-exec --login-choice skip 时定位 cases/）")
    ap.add_argument("--meta", default="app-meta.json",
                    help="app-meta.json（package/ability 来源）")
    ap.add_argument("--workdir", default="login-gate",
                    help="产物目录（默认 ./login-gate：login-receipt.json + popups/ 证据；随 run 归档）")
    args = ap.parse_args()

    if args.selftest:
        return run_selftest()
    if not args.sn:
        ap.error("--state/--ensure/--prompt/--anonymous-reset 需要 --sn")
    if not os.path.isfile(args.spec):
        sys.exit("LOGIN_GATE_FAIL: spec 不存在 %s（请生成 login-spec.json 并写入 login 节 "
                 "login 节；模板见本文件 docstring）" % args.spec)
    if args.pre_exec:
        return run_pre_exec(args)
    if args.state:
        return run_state(args)
    if args.prompt:
        return run_prompt(args)
    if args.ensure:
        return run_ensure(args)
    return run_anonymous_reset(args)


if __name__ == "__main__":
    sys.exit(main())
