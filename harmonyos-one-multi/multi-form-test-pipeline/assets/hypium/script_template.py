# -*- coding: utf-8 -*-
"""
hypium_script.py 模板 —— 每个用例目录下生成的执行脚本骨架（multi-form-test-pipeline 阶段3）

生成约定（章节二 hypium 生成原则的落地）：
1. 定位器优先级（v2.2.76 强化）：BY.key（工程 .id()）> runner.click_text（语义自愈
   文本点击）> BY.type。**严禁通过坐标确定控件点击位置**——driver.click((x,y)) 是
   lint raw_coord_click 硬违规（id-supplement.md 备案例外仍必须 guard_navigation）；
   icon-only 入口（无文本无 id）一律回 3-0b 补 .id() 后用 BY.key，不做 bounds 中心
   换算点击。文案以实采树为准（route-map 文案是候选非事实），click_text 自愈链
   （精确→树内语义匹配）兜底文案漂移，命中打印 TEXT_FALLBACK_HIT 留痕。
2. 脚本必须可重复执行：用例开始前调用 restart_to_anchor()，统一强制停止并重启应用，
   等待执行计划中本例的唯一起始锚点；失败最多重试一次，不用 BACK 恢复。结尾 close()
   温和退出释放。
3. 先读取所选 ux-judge 的 evidenceRequirements 和公开契约，在 case.json 规划采集点与角色引用。
   每次调用 runner.capture(name, purpose, capture_id=计划ID)；文件名不决定角色。
   判定前执行所选 UX Skill 的 --check-input，通过后再调用判定。
4. 旋转/折叠场景：用 runner.require_form(rotation)（try_rotate 未达成直接抛
    FormUnreachable，B4 硬约定）——禁止「WARN 后继续以当前形态执行」（run-213100/
    220220 实证：竖屏截图判横屏检测产出假 FAIL + 18s/例空探测）。模板主流程捕获
    FormUnreachable → runner.skip_case() 落盘 blocked 结果 → 打印 CASE_SKIPPED。
     （折叠形态（v2.2.28）：require_form(fold="folded"/"expanded"/"half"/"full")
      或组合 require_form("ROTATION_90", fold="expanded")——先软件开合（4607 隐藏
      服务；开合态确认 v2.2.36 DMS-first：PhysicalFoldStatus 词表主源，folded/
      half/expanded/full 四目标均严格确认，命令模板见 device-registry.json
      fold_control 节）后旋转（开合换屏后朝向语义才对齐新活动屏）；三折注意：
      full（三屏全展开 G，v2.2.37）= -g 全面板显示形态（full_form 配置设备可用
      ——仅 XT；易失：灭屏/任何开合命令弹回 M crop，形态内勿再发开合命令；
      物理全展开的 G 上幂等预检直接 True）；状态层 G 物理展开仍人工，且 -y 在
      G 上是退档到 M（执行链幂等预检防误弹）；close() 自动复原展开态防用例间
      形态泄漏（G2——三折从 full 只能复原到 M）；**Mate XT2 三形态（v2.2.40，registry v1.7；v2.2.116 expanded 面切 M左）**：
      folded/expanded/half/full 四语义目标与 XT 行为口径统一——
       folded/expanded 走显示层稳定通道（-m 外屏/-lf 内屏双屏左——v2.2.116 md 面；
       -f 双屏右退役为直发底层知识，实测带 Top=1136 显示偏移），query 窗口
       优先报语义名、覆盖全部 phys 类）、half 按别名落内屏双屏左
      （confirm_aliases 按 expanded 确认）；旧「设备级扩展形态 n/v/
       m_right」（v2.2.38）已退出管理面——set/query 不再受理（ValueError；
       M左 v2.2.116 以 expanded 语义面重返，2026-10-21 穿刺稳态 15min/a11y 树等价），
      直发 hidumper 词表随探针文档 §4A 散佚（管理面不受影响）；显示窗分钟级稳态无保证（再同步
      三归宿：稳定/重标一致对/回 G——e243/e243b/e244 实证），set 秒级
       严格确认不受影响，长用例形态内勿再发开合命令同 full 口径。
       **三折 UX-HEALTH 五面分形（v2.2.42）**：folded（F 外屏）/
       expanded±rotation（M 横/竖）/ full±朝向（G 横/竖）——full 用例
       形态内旋转走 motion@G（e239 双向实证不弹回）；G 竖 = 竖基底 -g
       直落或 full 后旋转（唯一未实证格：G 竖 try_rotate 正向，三折机
       回线后补）。
       穿刺记录见 references/device-registry.json fold_control note。
     旋转策略（v2.2.30）：tablet 支持；phone 不支持（用例不得声明旋转形态）；
     折叠屏仅展开态（内屏；v2.2.37 起含 full=G 全形态——motion@G 实测有效且
     不弹回）支持旋转——try_rotate 对不支持形态打印
      ROTATION_POLICY_DENY 并返回 False（→ FormUnreachable 留痕）。旋转写通道
     （v2.2.35）：③ 4607 -motion 姿态注入（harmonyrun 同源隐藏 SA，delta 标定
     闭环 + ③.5 折叠往返基底重置兜底；模拟器 -motion 为 no-op）；展开态姿态
     通道未达才转人工辅助轮询（ROTATION_ASSIST 提示操作者物理旋转、宽高比判
     达成；HYPIUM_ROTATION_ASSIST 控制超时，默认 60s、
     0 关闭；超时=人工亦不可达才 FormUnreachable）。旋转后不再
    锁定自动旋转（开关「开」进「开」出，静止真机无传感器漂移；模拟器漂移由
    判定侧 E3 形态断言兜底为显性 blocked，非假 FAIL）。
5. 执行失败时的修复循环（最多 4 轮）由外层执行器负责：读 run.log 的异常栈与
   hypium 日志修 locator/等待时间，不要在本脚本内 try 吞错。重跑轮由 HypiumCaseRunner
   构造时自动清空上一轮全部产物（screenshots/layout_trees/popups/captures.json/
   judgments/result.json——重执行=新证据=旧判定作废，v2.2.25：不清 judgments 时
   断点续判会复用过期判定，修复循环被架空）。
6. 执行→判定流式衔接：脚本打印 CASE_DONE 即本轮执行成功（捕获物已定稿），外层执行器
   随即由当前 Agent 加载 ux-judge Skill，按其公开契约判定，再用 ux_result_import.py 接入结果
   （判定器会自动刷新 run 级 03-ux-health-report.json），判定完成再进入下一用例——
   不等全量执行完再批量判定。
7. 一切设备操作经 HypiumCaseRunner：禁止脚本直接 import/实例化 hypium 的 UiDriver
   对象——窗口栈治理、弹窗自动清理、调试轮覆盖语义全在 runner/lib 里，直连全部丢失
   （run-215804 实证 3 例返工）。scenario_coverage_lint 对此硬拦截。
8. 登录态（v2.2.64 引入；v2.2.98 登录流模型简化——run 级置态层退役，用户裁决
   2026-10-14）：case.json loginState 必须显式声明（不限为any），anonymous 仅限检测目标=
   登录场景的用例（UX-H-05 登录弹窗类/ADAPT 登录页适配类——判据或页面命中
   登录信号词时生成器必须显式落 anonymous，lint 双向校验）。占位符按 loginState
   填：{{LOGIN_STATE_INIT}}（loggedIn → expect_logged_in=True；anonymous →
   auto_clear_login=False）；{{NAV_POPUP_CLEAR}}（loggedIn 非弹窗目标 →
   runner.clear_popups() 兜底；弹窗目标/anonymous → 空注释留痕——检测目标
    保护）；**{{LOGIN_ANON_PREFLIGHT}}**（anonymous → 生成器物化 login-spec login
   节 trigger 链为真实 runner 调用〔同 navigate() 风格〕+ runner.
    assert_anonymous_state(anonymous_markers, logged_in_anchor) + runner.
   restart_to_anchor() 探测后验证本例起点；loggedIn → 空注释留痕）——C 层兜底：用户违背
   装后提醒门「保持未登录」提醒仍登录时，已登录 → fail_case_login_state_
    preempted 落 fail 归因（计入分母）+ raise LoginStatePreempted → except
   分支打印 CASE_PREEMPTED 收尾；anonymous/unknown 放行（unknown 不猜测）。
   anonymous 批由执行编排排在最前（纯排序非门：logged-in 用例撞墙惰性翻转后
   anonymous 目标即失效——run 级置态已退役，排序保证状态全程只翻一次），登录
   用例场景内登录墙动作（收藏/点赞/评论/下单/关注）后必须补 clear_popups()。
11.5 ID 优先分层定位（v2.2.81）：所有交互/校验点定位优先级 id > text > type。

    标准入口 click_smart / find_smart（hypium_lib）：
    runner.click_smart(ident="btn_submit", text="提交", type="Button")
    → L1 BY.id 命中（稳定，不受文案/多语言/改版影响）
    → L2 BY.text + 语义自愈（id 缺失时降级）
    → L3 BY.type 兜底
    每层命中打印 LOCATOR_LAYER 留痕（报告可审计哪些控件还在 L2）。

    生成侧规则：
    a) 先从 02-test-cases.json 汇总全量用例涉及的页面和交互控件。
    b) 集中阅读对应 ArkTS 源码，优先复用稳定 ID；确有需要时批量为可交互节点补语义 ID。
    c) 源码改动完成后先构建、安装一次，再批量生成所有用例脚本并统一静态检查。
    d) 设备执行发现同页控件仍缺 ID 时，先合并审查其他相关用例，再批量修改、构建安装，
       只重跑受影响用例；禁止按单例反复补 ID、构建、安装。

    旧 click_text 保留兼容（存量脚本不强制迁移）；新脚本一律 click_smart。

12. 登录预置条件（v2.2.80）：登录是预置条件，不是导航步骤——在 navigate() 之前
    的 preconditions() 中完成，导航时不会再撞登录墙。

    脚本结构（v2.2.80 起）：
    ```
    runner.start_app()

    # def preconditions():
    #     Login before any navigation if target page needs it
    #     1. detect login state (go to mine tab, check for login markers)
    #     2. if not logged in -> mock login chain (checkbox -> one_tap -> confirm)
    #     3. verify logged in (hua_wei_yong_hu visible on tree)
    #
    # def navigate():
    #     Navigation (already logged in, no login wall expected)
    #     runner.click_text(mine_tab)
    #     runner.click_text(feedback_entry)
    #     assert runner.verify_page(feedback_page, [unique_keywords]), "目标页不符"
    #
    # def scenarios():
    #     Detection scenarios (execute on target page)
    ```

    判定「是否需要登录」：
    a) 3-0 probe 的 login_signals（页面树内有「去登录/一键登录」→ 该页需登录）
    b) 源码走读：目标页路由有 isLogin 守卫 / checkLogin() / 登录拦截器
    c) case.json 增 needsLogin: true 字段——生成侧从 ab/b 推导

    对比旧方案（v2.2.79 navigate_to 登录墙感知导航）：
    - 旧：导航→撞登录墙→mock登录→重走导航链（两次导航，慢且脆弱）
    - 新：登录→导航→verify（一次导航，干净且确定）✅

    旧规则保留：交互弹层先选后确定；确认按钮候选词表；verify_page 用目标页
    独有关键词（exclude_keywords 降为可选辅助，不再是主防线）。

13. 执行层页面核验+登录墙感知导航（v2.2.79，run-20261012-035336 13 例 pm 回灌）：

    **verify_page 三层防线**（v2.2.78 基础上 v2.2.79 精确化）：
    a) expect_keywords 必须是**目标页独有元素**——「问题描述」「上传图片」而非
       「反馈」——上游入口页也含入口文本（「意见反馈」），宽泛词=误通过=假绿。
    b) exclude_keywords 排除上游页特征——如 verify_page('反馈页', ['问题描述'],
       exclude_keywords=['我的收藏','去登录'])，当前页含排除词即 MISS。
    c) 登录墙自动检测——命中「去登录/一键登录/请先登录」词表打 LOGIN_WALL
       （区别于 NAV_MISS，调用方走 mock 登录重试而非直接放弃）。

    **navigate_to 登录墙感知导航**（v2.2.79 新 API）：
    runner.navigate_to('反馈页',
        steps=[('到我的页', lambda: runner.click_text('我的')),
               ('点意见反馈', lambda: runner.click_text('意见反馈'))],
        expect_keywords=['问题描述','上传图片'],
        exclude_keywords=['我的收藏','去登录'],
        login_handler=mock_login)
    → 撞登录墙自动调 login_handler → 登录后从头重走导航链。

    **旧规则保留**：交互弹层先选后确定；确认按钮候选词表；AppStorageV2 内存态登录。

11. 设备覆盖与并发（v2.2.77）：执行前 device_coverage --pre 检查设备类型在线（缺类型提醒连接）；
    执行用 parallel_exec 多设备并发（设备间并行、设备内串行采证；判定由当前 Agent 加载 ux-judge）；执行后 --post 检查未覆盖补充。
10. 登录健壮性（v2.2.76，三级降级链+预算）：L1 标准链（勾协议→一键登录→确认）
    → L2 mock 链（一键登录 error→「是否先模拟登录成功？」确认；验证码→「模拟验证码
    登录成功？」确认——词表已入 clear_popups 登录类）→ L3 放弃（尝试 ≤2 次；健康哨兵
    检出应用死亡 → runner.recover_app()（aa start→bm clean 复位→再拉起）→ 仍失败按
    app_crash blocked 如实记录并继续其余用例）。聚合登录 SDK 类 demo（crash_risk）：
    登录门控用例排尾执行隔离故障面；登录墙如实 page_mismatch 不硬闯。
9. 启动收敛（v2.2.74）：开屏广告偶发/链式弹窗的 demo，start_app 后用
   runner.ensure_anchor(anchor_key="本例起点id", extra_dismiss={"text":"确认返回",
   "confirm":"确定"}) 替代裸 sleep 等待——循环治理弹窗直到锚点出现（False=超时，
   导航断言应抛 NavigationLost 语义）。登录态进程级不持久的 demo：--ensure 无意义，
   登录前置直接编进导航子流程（若已登录早退；登录入口点击用 id，不用可能被布局
   缺陷偏移的文本锚点）。

占位符（生成时替换）：{{CASE_ID}} {{DEVICE_SN}} {{APP_PACKAGE}} {{APP_ABILITY}} {{LOGIN_STATE_INIT}} {{LOGIN_ANON_PREFLIGHT}} {{NAVIGATE_STEPS}} {{NAV_POPUP_CLEAR}} {{SCENARIOS}}
  {{APP_PACKAGE}}/{{APP_ABILITY}} 必须取自 app_meta.py 落盘的 app-meta.json（环境准备步骤 1 产出）——
  入口 ability 名从工程 module.json5 的 mainElement 发现，禁止默认 EntryAbility（v2.2.33 实证：
  EvalWeather/EvalExercise 的入口是 PhoneAbility，硬编码 EntryAbility 生成必败脚本且
  修复循环查不到根因）。
"""

import json
import os
import sys

from hypium import BY

# GBK 控制台自愈（v2.2.22 D2）：chcp 936 下 print 中文直接 UnicodeEncodeError 崩断执行链
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

sys.path.insert(0, r"{{SKILL_HYPIUM_LIB_DIR}}")  # assets/hypium 目录（hypium_lib.py 所在处）
from hypium_lib import HypiumCaseRunner, FormUnreachable, LoginStatePreempted

CASE_ID = "{{CASE_ID}}"
# eval-v2 H2：CASE_DIR 自解析（脚本所在目录）——生成脚本由不同 cwd 的执行器拉起时，
# 相对路径 "." 会解析到执行器 cwd 造成跨用例/跨工程的目录错位（实战发生过整套脚本串目录执行）。
CASE_DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))

runner = HypiumCaseRunner(device_sn="{{DEVICE_SN}}", case_dir=CASE_DIR,
                          app_package="{{APP_PACKAGE}}", app_ability="{{APP_ABILITY}}")
{{LOGIN_STATE_INIT}}  # 生成器按 case.json loginState 填：loggedIn → runner.expect_logged_in = True；
                       #                       anonymous → runner.auto_clear_login = False（登录类治理关）
def load_start_anchor():
    """读取本例声明起点；实际锚点在本例冷启动时验证，不要求预验收记录。"""
    run_dir = os.path.dirname(os.path.dirname(os.path.abspath(CASE_DIR)))
    with open(os.path.join(run_dir, "00-environment-prep.json"), encoding="utf-8") as f:
        if json.load(f).get("status") != "passed":
            raise RuntimeError("环境准备未通过")
    with open(os.path.join(CASE_DIR, "case.json"), encoding="utf-8") as f:
        case = json.load(f)
    with open(os.path.join(run_dir, "execution-plan.json"), encoding="utf-8") as f:
        plan = json.load(f)
    if plan.get("requires_state_observation", True):
        raise RuntimeError("尚未确认设备当前状态，禁止按未规划顺序执行")
    pre = case.get("preconditions") or {}
    from execution_plan import validate_start_anchor
    validate_start_anchor(pre)
    cid = case.get("caseId") or case.get("id")
    entry = next((item for item in plan.get("cases", []) if item.get("caseId") == cid), None)
    if not entry or entry.get("preconditions") != pre:
        raise RuntimeError("用例前置条件缺少执行计划或与计划不一致")
    anchor = pre["startAnchor"]
    key, text = anchor.get("key"), anchor.get("text")
    if bool(key) == bool(text):
        raise RuntimeError("起点须使用唯一key或text")
    if pre.get("firstLaunch") or pre.get("loginState") == "anonymous":
        runner.auto_clear_popups = False
        runner.auto_clear_login = False
    runner.expect_logged_in = pre.get("loginState") == "loggedIn"
    return key, text


def navigate():
    """导航链：从本例已验证起点到目标页。一步一个断言，失败交由外层归因。"""
    # {{NAVIGATE_STEPS}}
    # 示例（生成时替换为真实链）：
    # assert runner.click_if_exist(BY.key("tab_me")), "未找到「我的」Tab"
    # assert runner.click_if_exist(BY.key("me_login_entry")), "未找到登录入口"
    pass


def verify_target():
    """AI填写真实目标页唯一可见锚点；不能只校验首页或导航入口。"""
    raise NotImplementedError("AI填写 verify_target")


def scenarios():
    """检测场景构造 + 捕获点。顺序：静态 → 键盘 → 弹窗 → 遮挡(逐屏滚动)。"""
    # {{SCENARIOS}}
    pass


try:
    anchor_key, anchor_text = load_start_anchor()
    if not runner.restart_to_anchor(anchor_key=anchor_key, anchor_text=anchor_text):
        raise RuntimeError("无法确认本例起始锚点，停止本用例导航")
    {{LOGIN_ANON_PREFLIGHT}}  # 生成器按 case.json loginState 填（v2.2.98 C 层兜底）：anonymous → 物化
                               #   login-spec login 节 trigger 链（同 navigate() 风格的真实 runner 调用）+
                               #   runner.assert_anonymous_state(anonymous_markers=[…], logged_in_anchor={…})
                               #   + 重新调用 runner.restart_to_anchor() 验证本例起点（已登录 → 归因落盘 + raise
                               #   LoginStatePreempted 由 except 接住；放行后复位回启动页再 navigate()）；
                               #   loggedIn → 空注释留痕（登录墙治理撞墙时惰性触发，v2.2.98）
    navigate()
    runner.wait(2)
    {{NAV_POPUP_CLEAR}}  # 生成器按用例填：loggedIn 且非弹窗目标 → runner.clear_popups()（登录墙/链式弹窗兜底）；
                          #             弹窗目标用例（UX-H-05/ADAPT 弹窗类）或 anonymous → 空注释留痕（# skip nav clear: popup-target/anonymous）
    verify_target()
    scenarios()
    runner.record_execution("executed")
    print("CASE_DONE", CASE_ID)
except FormUnreachable as e:
    # B4（v2.2.23；v2.2.34 form_unreachable=error 计入分母；v2.2.47 kind 分型：
    # rotation_locked_by_app=真实发现·error 计入分母；rotation_channel_dead/
    # assist_timeout=blocked 不进分母——聚合层按 env_block.kind 分流）
    kind = getattr(e, "kind", "form_unreachable")
    runner.skip_case(kind, str(e))
    runner.record_execution("blocked", str(e))
    print("CASE_SKIPPED", CASE_ID, kind, str(e))
except LoginStatePreempted as e:
    # v2.2.98 C 层兜底（anonymous 启动探测）：已登录致检测目标消失——归因已由
    # fail_case_login_state_preempted 落盘（fail·计入分母，与 login_wall 方向对称），
    # 此为执行前置条件失败，不调用独立UX Skill；由执行计划处理状态问题
    runner.record_execution("failed", str(e))
    print("CASE_PREEMPTED", CASE_ID, str(e))
except Exception as e:
    runner.record_execution("failed", str(e))
    raise
finally:
    runner.close()
