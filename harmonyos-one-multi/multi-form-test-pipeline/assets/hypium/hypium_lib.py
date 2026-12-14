# -*- coding: utf-8 -*-
"""
hypium_lib.py —— 一多 UX 检测 hypium 执行共享库（multi-form-test-pipeline 阶段3执行引擎）

职责：把原 harmonyrun 执行 agent 的「工程化操作方法」固化为确定性代码——
  设备连接 / 应用启动 / 截图+布局树导出（成对捕获、逐用例归档）/
  滑动坐标公式（bounds 内 0.15/0.85 + 屏幕 90% 上限 + 兜底 0.55/0.45）/
  滚动停滞判定（连续2次捕获无主体变化）/ 旋转与折叠场景封装 /
  弹窗自动治理（权限类点同意、广告/营销类点关闭或跳过）。

滑动、停滞判断等公共操作由任务内python-hypium提供；UX判定规则由独立ux-judge维护。

依赖：hypium >= 6.0.7（pip 安装，设备侧由 uitest 服务支撑，hdc 连接）
用法：由每用例生成的 hypium_script.py 导入，不独立运行。
"""

import hashlib
import json
import os
import re
import subprocess
import sys
import time

from hypium import UiDriver, BY, KeyCode

# The common runtime is installed beside this Skill for each task.
import importlib.util
from pathlib import Path
_runtime_root = Path(os.environ.get("PYTHON_HYPIUM_SKILL_DIR") or
                     Path(__file__).resolve().parents[2].parent / "python-hypium")
_runtime_file = _runtime_root / "scripts" / "hypium_runtime.py"
if not _runtime_file.is_file():
    raise ImportError("Missing task-local python-hypium Skill; install the commit in runtime-dependencies.json beside this Skill or set PYTHON_HYPIUM_SKILL_DIR")
_runtime_spec = importlib.util.spec_from_file_location("_onemulti_python_hypium_runtime", _runtime_file)
_runtime = importlib.util.module_from_spec(_runtime_spec)
_runtime_spec.loader.exec_module(_runtime)
if _runtime.API_VERSION != 2:
    raise ImportError("Unsupported python-hypium runtime API")
HypiumOperations = _runtime.HypiumOperations

NavigationLost = _runtime.NavigationLost
FOLD_ARGS_DEFAULT = _runtime.FOLD_ARGS_DEFAULT
FOLD_SERVICE_DEFAULT = _runtime.FOLD_SERVICE_DEFAULT
FOLD_STATE_POLL = _runtime.FOLD_STATE_POLL
FOLD_STATE_TIMEOUT = _runtime.FOLD_STATE_TIMEOUT
FOLD_TARGETS = _runtime.FOLD_TARGETS
RE_DMS_BOUNDS = _runtime.RE_DMS_BOUNDS
RE_DMS_DISPLAY_ORIENTATION = _runtime.RE_DMS_DISPLAY_ORIENTATION
RE_DMS_EVENT = _runtime.RE_DMS_EVENT
RE_DMS_FOLD_LOCK = _runtime.RE_DMS_FOLD_LOCK
RE_DMS_PHYSICAL_FOLD = _runtime.RE_DMS_PHYSICAL_FOLD
ROTATION_ASSIST_POLL = _runtime.ROTATION_ASSIST_POLL
ROTATION_ASSIST_TIMEOUT_DEFAULT = _runtime.ROTATION_ASSIST_TIMEOUT_DEFAULT
ROTATION_CHANNELS = _runtime.ROTATION_CHANNELS
ROTATION_MAX_SENDS = _runtime.ROTATION_MAX_SENDS
ROTATION_MOTION_SETTLE = _runtime.ROTATION_MOTION_SETTLE
SWIPE_START_Y_CAP = _runtime.SWIPE_START_Y_CAP
_parse_bounds = _runtime._parse_bounds
attr_true = _runtime.attr_true
classify_fold_dms = _runtime.classify_fold_dms
classify_fold_state = _runtime.classify_fold_state
density_for = _runtime.density_for
dms_dump = _runtime.dms_dump
find_text_node = _runtime.find_text_node
hdc_shell = _runtime.hdc_shell
iter_tree_nodes = _runtime.iter_tree_nodes
def load_confirm_aliases(sn):
    return _runtime.load_confirm_aliases(sn, registry_path=Path(__file__).resolve().parents[2] / "references" / "device-registry.json")

def load_extra_forms_config(sn):
    return _runtime.load_extra_forms_config(sn, registry_path=Path(__file__).resolve().parents[2] / "references" / "device-registry.json")

def load_fold_cmd_config(sn):
    return _runtime.load_fold_cmd_config(sn, registry_path=Path(__file__).resolve().parents[2] / "references" / "device-registry.json")

def load_full_form_config(sn):
    return _runtime.load_full_form_config(sn, registry_path=Path(__file__).resolve().parents[2] / "references" / "device-registry.json")

def load_rotation_table(sn):
    return _runtime.load_rotation_table(sn, registry_path=Path(__file__).resolve().parents[2] / "references" / "device-registry.json")

parse_bounds = _runtime.parse_bounds
parse_dms_events = _runtime.parse_dms_events
parse_dms_state = _runtime.parse_dms_state
parse_fold_screens = _runtime.parse_fold_screens
def query_fold_state(sn):
    return _runtime.query_fold_state(sn, registry_path=Path(__file__).resolve().parents[2] / "references" / "device-registry.json")

read_density = _runtime.read_density
require_visible_node = _runtime.require_visible_node
send_posture = _runtime.send_posture
sibling_click_target = _runtime.sibling_click_target
capture_pair = _runtime.capture_pair


# GBK 控制台自愈（v2.2.22 D2）：chcp 936 下 print 中文直接 UnicodeEncodeError 崩断执行链，
# 头部统一兜底（errors=replace 保证永不因编码中断）
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

# 注：hypium >= 6.0.7 的 UiTree 是 UiDriver 的 cached_property（driver.UiTree），
# 且 driver.swipe 为高级语义 API：direction ∈ {UP,DOWN,LEFT,RIGHT}（大写）、
# distance 为 0-100 的屏幕百分比（非像素）、start_point 为像素坐标元组。

# ---------------------------------------------------------------------------
# 屏幕高度 90% 上滑起点上限表（公共执行库按屏幕尺寸选择安全起点）
# 滑动安全区域约束：垂直滑动起点 y 必须在 [屏高×10%, 屏高×90%] 区间
# ---------------------------------------------------------------------------


# ---------------------------------------------------------------------------
# 弹窗治理（v2.2.21；动机：EvalBeauty run-20260921-171840 ADAPT-SIZE-001-FOLD
# 冷启动隐私弹窗常驻遮挡检测目标，ADAPT-CP 误判「弹出框遮挡」）
#
# 分类规则：权限类（点同意）vs 广告/营销类（点关闭或跳过，跳过优先）；
# v2.2.50 增 登录类分策（一键登录→暂不→人工）/更新/评分/通知/实名类（点否定键）。
# 防误清检测目标的三条边界（stage3-test-exec.md「弹窗治理」节同源）：
#   ① 触发入口：start_app 收尾（auto_clear_popups=False 可关）+ 脚本显式调用
#      clear_popups()（v2.2.64 起生成器受控插入：导航后 wait(2) 兜底 + 登录墙
#      动作后——见 stage3「弹窗治理」节；弹窗目标用例/anonymous 用例不插）；
#      登录类另有细粒度开关 auto_clear_login=False（loginState=anonymous 的用例
#      ——登录面板是检测目标，只跳登录类，privacy/权限/广告照清）。绝不挂
#      capture()——UX-H-05 弹窗检测步骤需故意触发并捕获弹窗，截屏前自动清
#      会销毁判定证据；
#   ② 每轮清理前证据归档到 popups/（截图+树快照+popup_events.json），不注册
#      captures.json——判定主输入与报告画廊不消费，被清掉的弹窗仍可事后审计；
#   ③ 面积护栏：非 Paf 精准 key 的匹配要求按钮面积 < 10% 屏面积，防误点
#      正常页面的大 CTA/大面板按钮。
# ---------------------------------------------------------------------------
PERMISSION_KEY_RE = re.compile(r"Paf\.Permission\.button_confirm")  # 原子化服务隐私弹窗（实测 key，精确）
# v2.2.64：确认词表从全等元组（原 PERMISSION_CONFIRM_TEXTS）改为正则——全等匹配
# miss「同意并登录」等一键登录确认链变体（弹窗方案层 2.5 形态 A 补漏）；原有
# 全等覆盖逐一兼容（run-20260923 实证三键竖排变体：本次使用允许/仅使用期间允许/不允许）
PERMISSION_CONFIRM_RE = re.compile(
    r"^(同意(并继续|并登录|登录)?|允许|仅(本次|使用期间)?允许|本次使用(期间)?允许)$")
AD_SKIP_TEXT_RE = re.compile(r"^(跳过广告|关闭广告|跳过(\s*\d+(\.\d+)?\s*(s|秒)?)?)$")  # 跳过类（含倒计时）
AD_OTHER_TEXT_RE = re.compile(r"^(以后再说|稍后再说|知道了|关闭)$")  # 公告/挽留类兜底
AD_KEY_RE = re.compile(r"(close|skip|jump)", re.I)  # 无文本 × 图标的语义 key 兜底
AD_KEY_BLACKLIST_RE = re.compile(r"^AtomicService", re.I)  # 原子化服务容器系统 chrome（×是关整个 app，非弹窗关闭；run-171840 实证误命中）
POPUP_AREA_MAX_RATIO = 0.10  # 面积护栏阈值（占屏面积比上限）

# v2.2.50 登录/更新/评分/通知/实名类（用户裁决 2026-09-29）：
#   登录分策（单一策略，无开关）——①一键登录键自动点（唯一自动点的登录确认键）；
#   ②无一键登录有暂不键 → 自动点暂不（批量跑不卡屏）；③只剩手动登录键
#   （立即登录/手机号登录/微信登录等，永不自动点）→ LOGIN_ASSIST 人工辅助
#   （clear_popups 内提示+轮询，HYPIUM_LOGIN_ASSIST_TIMEOUT 默认 60s，0=关）。
# v2.2.64 词表修复（弹窗方案层 2）：华为官方 UI 用「帐」非「账」——原全锚定正则
# miss 后连 LOGIN_MANUAL_SIGNAL 都不落（静默残留主因之一）；帐/账兼收 + 「并注册」
# 尾缀容忍，manual 信号同步帐/账变体（一键登录 miss 时至少进 LOGIN_ASSIST 提示）。
# 误点防线不降级：面积护栏（<10% 屏面积）保留，词表放宽的误报面由护栏承接。
LOGIN_ONE_TAP_RE = re.compile(r"^((华为[帐账]号|本机号码)?一键登录(并注册)?|继续登录)$")  # 自动点
LOGIN_DISMISS_TEXTS = ("暂不登录", "暂不注册", "暂不使用", "跳过登录")  # 自动点
LOGIN_MANUAL_SIGNAL_RE = re.compile(  # 人工信号（仅触发 LOGIN_ASSIST，绝不点击）
    r"(立即登录|去登录|马上登录|[帐账]号登录|手机号登录|[帐账]号密码登录|验证码登录|"
    r"其他方式登录|微信登录|QQ登录|苹果登录|获取验证码)")
# v2.2.70 登录收尾状态机（LOGGING_IN）词表——仅 login_completion 语境激活，
# 全局激活必误点（「确定/好的/继续」在正常页面太常见：删除确认/退出挽留等）。
# 授权链：系统授权确认（同意并继续/允许…）+ 提示弹窗确认（确认/确定/好的/
# 知道了/明白了/OK）+ 登录链中间态（继续登录）。永不点名单天然由白名单排除
# （不同意/取消/暂不/退出 不在表内，正则全等锚定不误吞「继续购物」类前缀文本）。
LOGIN_MOCK_CONFIRM_RE = re.compile(r"是否先模拟登录成功|模拟验证码登录成功")  # v2.2.76 聚合登录 mock 通道（WSD 实证：一键登录 error→模拟确认 dialog）
# v2.2.91 一键登录弹窗通用探索循环（用户裁决 2026-10-13，全工程通用）：一键登录
# （协议已勾选）后出现的取消/确定类选择弹窗不再锚定文案猜键——mock 词表只锚
# 「确认」miss「确定」变体（ExerciseAndFitness 温馨弹窗实证）、授权链词表又会
# 无差别抢点确定；改由 _explore_post_one_tap_dialog 取消→确定交替探索+登录态
# 验证接管（先走无害路径，4 次未成=无法登录），详见方法注释。
LOGIN_AUTH_CHAIN_RE = re.compile(
    r"^(同意并继续|同意并登录|继续登录|继续|允许|始终允许|仅本次允许|"
    r"仅在使用中允许|仅使用期间允许|本次使用允许|本次使用期间允许|"
    r"确认|确定|好的|好|知道了|我知道了|明白了|明白|OK|同意)$")
LOGIN_ACCOUNT_ROW_RE = re.compile(r"\d{3}\s*\*{2,}\s*\d{2,}")  # 掩码账号行（177******96）
# 更新/评分/通知/实名：点否定键（以后再说/关闭/知道了 已被 AD 类词表覆盖，此处补专用词）
DISMISS_EXTRA_RES = (
    (re.compile(r"^(下次再说|暂不更新)$"), "update"),
    (re.compile(r"^(暂不评价|残忍拒绝|残忍离开)$"), "rate"),
    (re.compile(r"^暂不开启$"), "notify"),
    (re.compile(r"^暂不(实名|认证)?$"), "realname"),
)

# v2.2.64 协议确认链（弹窗方案层 2.5 形态 B，勾选框式——此前完全未覆盖）：登录面板
# 带「同意《协议》和《隐私声明》」勾选框，不勾点登录键无效（toast，树无变化）——
# checkbox 节点不在 is_btn 类型门内、「点击未生效」走 POPUP_STUCK 上滑自愈对勾选
# 无效。识别：type 含 checkbox，或按钮文本命中「阅读并同意协议」语义（「不同意」
# 否定文本永不点）。两道防误勾护栏：① 语境门——仅当同树存在登录信号（one_tap/
# dismiss/manual_signal）或调用方声明登录语境（login_gate --ensure）才产出动作，
# 普通注册页表单的协议 checkbox（业务态非拦截弹窗）零动作；② 面积护栏沿用。
PROTOCOL_CHECK_TYPE_RE = re.compile(r"checkbox", re.I)
PROTOCOL_CHECK_TEXT_RE = re.compile(r"我已阅读并同意|阅读并同意|同意.{0,24}(协议|条款|政策|声明)")


# v2.2.47 分型判据（用户裁决 2026-09-29，第一原则——先定责任再定口径）：
#   form_unreachable      ① 策略拒绝（phone/非展开态/半折锁定）——执行链交付不了
#                          = 执行错误，计入分母（v2.2.34 口径不变）
#   rotation_locked_by_app② 应用锁定方向（DMS 已转、app 层持续钳制 ≥2s——有回执的
#                          确凿证据）或标定实证（X5 桌面可达横屏、前台 app 拉回竖屏）
#                          = 真实发现非误报 → error 计入分母，报告语义=被测 app 缺陷
#   rotation_channel_dead ③ 通道无回执（RPC/-motion 全静默）——**禁止下「不可达」
#                          结论**（无法归因 app vs 设备层）→ blocked 待人工复核，
#                          不进分母
#   assist_timeout        ④ 人工辅助轮询超时（默认关闭）→ blocked 不进分母
FORM_BLOCK_KINDS = ("form_unreachable", "rotation_locked_by_app",
                    "rotation_channel_dead", "assist_timeout")
# 计入分母的 error 类 kind（v2.2.34 form_unreachable + v2.2.47 locked_by_app）
FORM_ERROR_KINDS = ("form_unreachable", "rotation_locked_by_app")

# ------------------------------------------------------- 旋转锁记忆（v2.2.54）
# 首次实测 rotation_locked_by_app 后，run 级记忆文件让同（设备 SN+bundle+目标朝向+
# 页面键）的后续用例直接回放分型——省 10-40s/例的重复 try_rotate（钳制检测 2.5s 窗口+
# 多枚举重试+折叠基底重置）、分型零抖动（时序敏感的钳制检测不再在 locked/channel_dead
# 间漂移）、设备不再被反复「转过去又弹回」晃动前台 app 状态。
# 三条红线：① 只记有回证的 app 锁（rotation_locked_by_app）——channel_dead/
# assist_timeout/fold 开合失败是环境瞬态，记忆会把一次抖动固化成整 run 放弃；
# ② 键带页面（锁是页/能力级而非包级——视频页锁横屏/其余页自由旋转是合法设计，
# 包级键会把 A 页锁定错杀成全 app 锁定，B 页用例被假 error 污染分母）；③ 生命周期
# 严格 run 级（绝不跨 run——app 更新可修复锁，跨 run 记忆换来 staleness 假发现）。
ROTATION_LOCK_MEMORY_FILE = "rotation-lock-memory.json"


def rotation_memory_enabled() -> bool:
    """记忆开关：HYPIUM_ROTATION_MEMORY=0 关闭（默认开，与 LOGIN/ROTATION_ASSIST
    环境变量族同模式——无人值守默认最优，需要原始逐例实测时显式关）。"""
    return os.environ.get("HYPIUM_ROTATION_MEMORY", "1").strip() != "0"


def rotation_page_key(case_dir: str) -> str:
    """页面键（纯函数）：case.json 的 page + test_steps.action 链 → sha1 前 8 位。

    app 方向锁是页/能力级——键不带页面会把「A 页锁定」错杀成「全 app 锁定」。
    case.json 缺失/不可解析 → 空串键（跨页共享的退化口径，记忆条目 page_key
    字段留痕可审计）。page 字段兼容 str/dict 双形态（与 llm_judge 同口径）。"""
    try:
        with open(os.path.join(case_dir, "case.json"), encoding="utf-8") as f:
            case = json.load(f)
        steps = [s.get("action") for s in (case.get("test_steps") or [])
                 if isinstance(s, dict) and s.get("action")]
        raw = json.dumps({"page": case.get("page"), "steps": steps},
                         ensure_ascii=False, sort_keys=True)
        return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:8]
    except Exception:
        return ""


def rotation_lock_match(entries, device_sn: str, bundle: str,
                        rotation: str, page_key: str):
    """记忆条目匹配（纯函数）：四元组全等 → 条目 dict，否则 None。"""
    for e in (entries or []):
        if (e.get("device_sn") == device_sn and e.get("bundle") == bundle
                and e.get("rotation") == rotation
                and e.get("page_key") == page_key):
            return e
    return None


class FormUnreachable(RuntimeError):
    """B4 形态不可达（v2.2.23；v2.2.28 扩展；v2.2.30 旋转策略；v2.2.47 kind 分型）：
    try_rotate 全方向失败（kind 见 FORM_BLOCK_KINDS）/ 旋转策略拒绝（phone、折叠屏
    非展开态——见 try_rotate）/ set_fold_state 未确认（折叠屏物理折叠态不可软旋转、
    4607 开合命令不受理等——kind 恒为 form_unreachable）。

    模板约定：脚本捕获本异常 → runner.skip_case(e.kind, ...) 落盘 blocked 结果并
    打印 CASE_SKIPPED（执行器不调判定）。形态错配的截图进判定层只会产出假
    FAIL——run-220220 实证：旋转失败 WARN 后继续，竖屏截图判「横屏检测」、
    run-213100 FOLD-LAND 全 4 捕获点实测 portrait 仍判横屏用例。

    v2.2.47：异常携带 kind 属性（skip_case / llm_judge / report_builder 按 kind
    分流聚合口径——②真实发现与③待人工复核不再混入裸 form_unreachable）。"""

    def __init__(self, message: str, kind: str = "form_unreachable"):
        super().__init__(message)
        self.kind = kind if kind in FORM_BLOCK_KINDS else "form_unreachable"


# ---------------------------------------------------------------------------
# 树相对导航纯函数（v2.2.63）——离线可测，UiTree dump 的节点 schema：
# {attributes: {type/text/bounds/id/key/clickable/...}, children: [...]}
# ---------------------------------------------------------------------------

_BOUNDS_RE = re.compile(r"\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]")


# ---------------------------------------------------------------------------
# 折叠屏软件开合（v2.2.28，穿刺实证 2026-09-23 Mate X5 ALT-AL10 / SN 22N0223A17012182）
#
# 机制：hidumper 隐藏服务 4607（hidumper -ls 不列出；对照法判真——无效 id 回空
# 输出、4607 回 DisplayManagerService banner）注入 Posture/Hall 姿态实现活动屏
# 切换（虚拟折叠，铰链物理状态不变）。命令集（-h 回显 Usage 节）：
#   -p 折叠 / -y 展开 / -z 半折悬停 / -m 主屏 / -sub 副屏 / -motion,0-3 旋转角
# 状态信号（v2.2.36 DMS-first；v2.2.37 G 归 full）：DMS PhysicalFoldStatus 词表
# （FOLDED/HALF_FOLD/EXPAND/FOLD_STATE_EXPAND_WITH_SECOND_EXPAND →
# folded/half/expanded/full，三折 G 状态层词表直报 full；显示层 G = EXPAND +
# 全面板 Bounds，与 M 靠 Bounds 区分，full_form 配置门控）——SUSPEND/灭屏期间
# 仍可读（Pura X Max 实证）。
# v2.2.37 三折 G 显示形态（fold="full"，-g）：显示窗 modeset 直达全面板
# （PhysicalFoldStatus 不动——与状态层 G 两层分离；XT snapshot 实证 3184x2232
# 渲染）——仅 full_form 配置设备可用（registry per_device 门控，防双折误发）；
# 灭屏/任何开合命令即弹回 crop（易失性），使用前 wake+Bounds 复核。
# v2.2.38 Mate XT2（LAP-AL10，五内屏形态）两词族实证（探针 2026-09-28）：
#   旧词族 -p/-y/-z 仍全仿真（phys+bounds 同变，词表同 XT——XT2=超集）；新词族
#   -m/-n/-v/-f/-lf/-g 纯显示层 modeset（bounds 变、phys 不动，按名与 4607 数字
#   形式等价受理）。full 语义统一收紧为「显示层全面板」：SECOND_EXPAND+非全面板
#   窗口（XT2 独有组合：物理全开显示窗可停 M左 2128x2232）不再词表直报 full，
#   防幂等假直通拿错窗口；XT 行为不变（物理全开时显示恒跟随全面板）。N/V/M左
#   三态 = 设备级 extra_forms 目标（per_device 配置 arg+bounds，确认走 Bounds
#   无序对匹配；尺寸互斥实证：1136/1056/2128x2232 不与 1140x2442/2048x2232/
#   2232x3184 冲突）。
# v2.2.39 XT2 瞬态发现 + outer/m_right（e243 实测 2026-09-28，后被部分修正）：
#   旧词族 -p/-y/-z 写 phys 词与物理真值冲突 → DMS（订阅 Posture/Hall 传感器）再
#   同步级联打回（事件日志实证 ~10s）——物理全开设备上 folded/half/expanded 为
#   瞬态；新词族 -m/-n/-v/-f/-lf/-g 不碰 phys。曾据 60s+ 无回弹判「粘性稳定」，
#   e243 复核修正：显示层窗口寿命是变量（30s~分钟，再同步事件驱动），收敛去向
#   二分——回 G 或重标为一致对（phys=EXPAND+M右 窗口保持）。exclude_dms_class
#   排除机制（outer 排 folded / m_right 排 half+expanded）随 v2.2.40 语义影子
#   上线而退出 XT2 配置（机制保留，synthetic 离线覆盖）。
# v2.2.40 XT2 三形态模型（用户裁决，registry v1.7）：extra_forms 语义影子——
#   条目名与语义目标同名（folded=-m 外屏 1140x2442 / expanded=-f M右 2048x2232），
#   set 走 extra 分支绑显示层稳定通道（绕开瞬态 -p/-y），query 窗口优先报语义名
#   （窗口即形态，覆盖全部 phys 类——HALF_FOLD/EXPAND+M右 均报 expanded）；跨设备
#   与 XT 词表统一（folded/expanded/full 三目标行为口径一致）。half 在 XT2 语义
#   不可达（M右窗口与 expanded 共享）：args 映射 half + per_device confirm_
#   aliases（set('half') 落双屏、按 expanded 别名确认 True）。N/V/outer/
#   m_right 退出管理面（直发 hidumper 可达，词表随探针文档散佚）。
# v2.2.116（用户裁决）：XT2 expanded 语义面切 **M左**（-lf 2128x2232，md 断点
#   验证面）——M右(-f) 退役为直发底层知识（实测带 Top=1136 显示偏移，疑与页面
#   不可达相关）；half 跟随 -lf；M左 重返管理面（穿刺实证：任意基底直达/幂等/
#   稳态 15min 零翻转/a11y 树完整等价/709vp 仍 md 档）。per_device 机型键化
#   （LAP-AL10=XT2/GSI-AL00=XT，运行时机型键优先 SN 键回退——见 python-hypium
#   _per_device_entry）。稳定性（e243 实证，M右 时代）：
#   full 自然稳定；expanded 两归宿（重标 EXPAND+M右 一致对窗口保持稳定 / 回 G）；
#   folded 物理全开时寿命变量（30s~分钟回 G，再同步事件驱动）。
# RS foldScreenIds_+双屏 powerStatus 降为回退：三折 XT RS 恒单屏无区分度、
# Pura X Max 内屏 SUSPEND 误判 screen_off（2026-09-28 XT 四轮/Pura X Max 两轮
# 探针）。判定/切换前必须先唤醒不变（穿刺误判根源：灭屏 + -ls 不列 4607；
# SUSPEND 期间 -motion 受理被屏蔽，Pura X Max 实证）。
# 命令模板可被 references/device-registry.json 的 fold_control 节按设备覆盖。
# 完整穿刺记录见 references/device-registry.json fold_control note。
# ---------------------------------------------------------------------------
# v2.2.38：设备级扩展目标（Mate XT2 N/V/M左）走 registry per_device extra_forms，
# 不进 FOLD_TARGETS（其他设备无此形态）——set_fold_state 按「语义 ∪ 本机 extra」受理
# v2.2.47 默认 60→0：无人值守 run 不等人手——通道失败按 kind 分型留痕
# （rotation_channel_dead 待人工复核），需要人工兜底时显式设环境变量开启。


# 回执通道合法集（load_rotation_table 结构校验 + selftest 断言共用）


# ---------------------------------------------------------------------------
# DMS 显示姿态读回 + 4607 -motion 姿态注入（v2.2.35，逆向自 harmonyrun 0.4.11
# live 实证链：HOP-AL00/ALT-AL10/GRL-AL10 三折叠 2026-06-11 12 数据点）
#
# 写通道：hidumper -s 4607 -a -motion,<N>（与开合 -p/-y/-z 同一隐藏 SA）——
# N ∈ 0-3 是**机身姿态空间**（0=竖直、1=顺时针 90°、2=180°、3=270°）。普通
# 手机姿态=显示；展开折叠屏内屏面板横装（DefaultDeviceRotationOffset 270）、
# 姿态空间与显示空间错位一个 90° 步进——驱动侧「发姿态→读显示→实测
# delta=(display-posture)%4 按折叠形态缓存→重瞄」闭环，校准后一跳命中。
# 读通道：hidumper -s DisplayManagerService -a -a（按名调 SA，无数字 id 依赖）
# → DisplayOrientation（0/2 恒 W<H、1/3 恒 W>H——live 实证语义源）+ Bounds
# <L,T,W,H>（当前朝向逻辑边界）+ PhysicalFoldStatus / FoldLockStatus。dump 内
# Orientation:/Rotation:/ScreenRotation: 同名噪声字段值互异，只认上述四字段。
# RenderService render resolution 是面板常量、不随逻辑旋转变（X5 竖屏窗口恒
# 报 2496x2224 实证 2026-09-28）——朝向判定永不用 RS。
# ---------------------------------------------------------------------------


# v2.2.47 回执通道：DMS dump 尾部「最近旋转事件」日志行（XT/X5 2026-09-29 标定
# 实证格式，毫秒级时间戳 + 旋转后尺寸 + 事件类型）。样例行：
#   [09-29 14:23:48.109]: screenId: 0 rotation: 0 width: 3184 height: 2232 type: ROTATION_BEGIN
# 固定宽度时间戳（MM-DD HH:MM:SS.mmm）字典序=时序（跨天翻转场景单次 dump 内
# 不出现，回执判定仅比较同 dump 前后两次——见 _send_with_receipt）。


# ---------------------------------------------------------------------------
# 滑动起点活区计算（v2.2.83，纯函数可离线回归）
#
# 动机（DriverLicenseExam1 run-20261012-125002 HOME-LAND H-02 假阴性复盘）：
# 折叠屏展开态 2584×1828，底部 TabBar(y1393-1751，高358px≈屏高20%)悬浮压盖主
# 滚动区(Scroll y790-1751)下部 37%——旧公式上滑起点 y1+0.85h≈1606 落入 TabBar，
# 手势命中链（TabBar→Tabs 横向链）不含 Scroll，垂直滚动事件永远收不到；90% 屏高
# cap(1645) 因 TabBar 上沿只到屏高 76% 而失效。4 次换参上滑全部零位移被 v4.5 决策
# 表行②机器判 pass——「采集失效型假阴性」：同页折叠态 HOME-CLOSE 实证 SWIPE_
# VERIFIED 可滚 3 屏、用户手工可滑（手指自然落在 TabBar 之上活区 y790-1393）、
# Row212 三个 110px 图标被裁成 4px 高证明内容实际溢出到视口底边之下。屏级
# 10%/90% 护栏只防系统栏不防应用内浮层——此为「换挡盲区」。
#
# 活区 = 滚动容器 bounds 减「非家族浮层」遮挡带：
#   家族 = 容器祖先链 + 自身 + 子孙（Tabs 在容器内是合法家族；兄弟 TabBar 压盖
#   才是浮层；窗口根节点是祖先天然免检——否则全屏根节点会误判成最大遮挡物）；
#   浮层认定 = 与容器相交 + 非家族 +（带级：高≥8%屏高 且 宽≥30%容器宽 / 点级：
#   覆盖候选起点 且 ≥20×20——细小装饰不误伤）。
# 起点公式 0.85/0.15 语义不变，改作用于活区带（up 取最低可用带的 85%，down 取
# 最高可用带的 15%）；可用带阈值：高≥48px 且 ≥6% 容器高。无可规避活区 → FATAL
# （起点回退旧公式 + SWIPE_OCCLUDED_FATAL 信号——零位移证据不可用于「无溢出」
# 结论，判定侧 guard 对此不机器定论）。
# ---------------------------------------------------------------------------


def root_has_mock_login(root) -> bool:
    """树内是否出现聚合登录 mock 确认消息（v2.2.76，WSD 实证词表）。纯函数。"""
    def _w(n):
        a = n.get("attributes") or {}
        t = (a.get("text") or "")
        if t and LOGIN_MOCK_CONFIRM_RE.search(t):
            return True
        return any(_w(c) for c in n.get("children") or [])
    return _w(root)


def semantic_text_node(root, intent: str):
    """意图文本的树内实际文案匹配（v2.2.76 自愈导航纯函数）：
    精确 → 子串包含（双向）→ 2 字滑窗关键词交集（≥2 共现，取最高分）。
    返回实际文案或 None——调用方以实际文案走组件级点击（禁坐标）。"""
    texts = []
    def _w(n):
        a = n.get("attributes") or {}
        t = (a.get("text") or "").strip()
        if t:
            texts.append(t)
        for c in n.get("children") or []:
            _w(c)
    _w(root)
    if intent in texts:
        return intent
    for t in texts:
        if len(intent) >= 2 and (intent in t or t in intent):
            return t
    keys = {intent[i:i+2] for i in range(max(len(intent) - 1, 1))}
    best, best_score = None, 0
    for t in texts:
        if abs(len(t) - len(intent)) > 8:
            continue
        score = sum(1 for k in keys if k in t)
        if score >= 1 and score > best_score:
            best, best_score = t, score
    return best


def scan_popup_actions(root: dict, screen_w: int, screen_h: int,
                       login_context: bool = False, logging_in: bool = False) -> list:
    """扫描布局树返回弹窗处置动作（分类纯函数，离线可测：历史 layout_trees 喂入即可回归）。

    返回按优先级排序的动作列表：[{kind, key, text, bounds, via, priority, subkind}]——
    kind: 'permission'（点同意）/ 'ad'（点关闭或跳过）/ 'login'（分策，见 subkind）
          / 'update'/'rate'/'notify'/'realname'（点否定键，v2.2.50）
    subkind（仅 login）: 'protocol_check'（v2.2.64 协议勾选框，先勾再点登录）
          / 'one_tap'（一键登录，自动点）/ 'dismiss'（暂不类，自动点）
          / 'manual_signal'（手动登录键信号，绝不点击——执行侧触发 LOGIN_ASSIST）
          / 'auth_chain'（v2.2.70 授权链+提示确认词，仅 logging_in 语境）
          / 'account_row'（v2.2.70 掩码账号行（账号选择页本机号码），仅 logging_in）
    priority: 0=权限 key（Paf 精准）1=权限文本/协议勾选框（先于登录键，链式循环
              天然形成「勾选 → 点登录 → 点确认」三段编排）2=广告跳过文本/一键登录/
              授权链/账号行 3=广告兜底文本/登录暂不/更新评分通知实名否定键
              4=广告 key 兜底（无文本 × 图标）8=登录手动信号（仅信号）。
    login_context（v2.2.64 语境门）：True = 调用方显式声明登录语境（login_gate
    --ensure 主动登录）——协议勾选框无需同树登录信号在场即产出动作。
    logging_in（v2.2.70 收尾语境）：True = 一键登录已点击后的收尾窗口——
    auth_chain/account_row 词表激活（点过 one_tap 后不论出现系统授权页、
    提示弹窗、账号选择页均自动处置直至锚点命中）。
    key 兜底仅在按钮无文本时启用（有文本走文本匹配，避免 close 类 key 的页面控件误点）。
    """
    acts = []
    protocol_cands = []
    protocol_checked_seen = False  # v2.2.91 树内协议 checkbox 已勾选信号
    screen_area = max(screen_w * screen_h, 1)

    def _mk(kind, key, text, b, via, pri, subkind=""):
        return {"kind": kind, "key": key, "text": text, "bounds": b,
                "via": via, "priority": pri, "subkind": subkind}

    def walk(node):
        nonlocal protocol_checked_seen
        attrs = node.get("attributes", {})
        key = attrs.get("key") or ""
        text = (attrs.get("text") or "").strip()
        t = (attrs.get("type") or "").lower()
        b = _parse_bounds(attrs.get("bounds", ""))
        area_ok = b is not None and \
            (b["x2"] - b["x1"]) * (b["y2"] - b["y1"]) < POPUP_AREA_MAX_RATIO * screen_area
        is_btn = "button" in t or t == "text"
        # v2.2.64 协议勾选框候选（type 门绕过 is_btn——Checkbox 类型两道都不含）；
        # 「不同意」否定文本永不点；语境门在收尾统一裁决（同树登录信号 or login_context）
        if area_ok and "不同意" not in text:
            # v2.2.91 勾选态感知：checkbox 节点 checked=true 只记信号不产出——
            # 勾选生效不消弹窗、树签名不变，原实现每轮重复产出同动作 →「点击
            # 未生效」POPUP_STUCK 误报卡死三段链（ExerciseAndFitness
            # run-20261009-171131 实证 login_privacy_checkbox 勾选成功仍报
            # stuck，one_tap 永不执行）；标签节点无 checked 属性，收尾由
            # protocol_checked_seen 联动抑制（防 round2 误点标签致面板丢失）
            def _protocol_cand():
                if PROTOCOL_CHECK_TYPE_RE.search(t):
                    return _mk("login", key, text, b, "type", 1, "protocol_check")
                return _mk("login", key, text, b, "text", 1, "protocol_check")
            if PROTOCOL_CHECK_TYPE_RE.search(t):
                if str(attrs.get("checked") or "").strip().lower() == "true":
                    protocol_checked_seen = True
                else:
                    protocol_cands.append(_protocol_cand())
            elif text and is_btn and PROTOCOL_CHECK_TEXT_RE.search(text):
                protocol_cands.append(_protocol_cand())
        if is_btn and PERMISSION_KEY_RE.search(key):
            acts.append(_mk("permission", key, text, b, "key", 0))
        elif text and is_btn and area_ok and logging_in and text == "确认" and root_has_mock_login(root):
            # v2.2.76：mock 登录确认 dialog（消息含「模拟登录/验证码成功」，按钮=取消/确认）——点确认
            acts.append(_mk("login", key, text, b, "text", 1, "auth_chain"))
        elif text and is_btn and area_ok:
            if PERMISSION_CONFIRM_RE.match(text):
                acts.append(_mk("permission", key, text, b, "text", 1))
            elif AD_SKIP_TEXT_RE.match(text):
                acts.append(_mk("ad", key, text, b, "text", 2))
            elif AD_OTHER_TEXT_RE.match(text):
                acts.append(_mk("ad", key, text, b, "text", 3))
            elif LOGIN_ONE_TAP_RE.match(text):
                acts.append(_mk("login", key, text, b, "text", 2, "one_tap"))
            elif logging_in and LOGIN_AUTH_CHAIN_RE.match(text):
                acts.append(_mk("login", key, text, b, "text", 2, "auth_chain"))
            elif text in LOGIN_DISMISS_TEXTS:
                acts.append(_mk("login", key, text, b, "text", 3, "dismiss"))
            elif logging_in and LOGIN_ACCOUNT_ROW_RE.search(text):
                acts.append(_mk("login", key, text, b, "text", 2, "account_row"))
            else:
                hit_kind = None
                for pat, k in DISMISS_EXTRA_RES:
                    if pat.match(text):
                        hit_kind = k
                        break
                if hit_kind:
                    acts.append(_mk(hit_kind, key, text, b, "text", 3))
                elif LOGIN_MANUAL_SIGNAL_RE.search(text):
                    acts.append(_mk("login", key, text, b, "text", 8, "manual_signal"))
        elif not text and key and area_ok and AD_KEY_RE.search(key) \
                and not AD_KEY_BLACKLIST_RE.match(key):
            acts.append(_mk("ad", key, text, b, "key", 4))
        for child in node.get("children", []):
            walk(child)

    walk(root)
    # v2.2.91：一键登录键在场 → 掩码账号行让位——同树出现两者=登录面板（掩码行
    # 是「华为账号绑定号码」展示行，点了无效），非账号选择页；原实现同 priority 2
    # 按树序账号行在前，抢在 one_tap 前被点、反复无效报 POPUP_STUCK（
    # ExerciseAndFitness 实证）。账号选择页（无一键登录键）行为不变。
    if any(a.get("subkind") == "one_tap" for a in acts):
        acts = [a for a in acts if a.get("subkind") != "account_row"]
    # v2.2.64 语境门：协议勾选框仅在登录语境（同树登录信号 or 调用方声明）产出——
    # 普通注册页表单的协议 checkbox 是业务态非拦截弹窗，零动作防误勾；
    # v2.2.91 勾选态门：树内任一协议 checkbox 已勾选（checked=true）→ 全部协议
    # 候选含文本标签节点不产出（勾选已生效，防标签误点反勾/面板丢失）
    if (login_context or any(a["kind"] == "login" for a in acts)) \
            and not protocol_checked_seen:
        acts.extend(protocol_cands)
    acts.sort(key=lambda a: a["priority"])
    return acts


def classify_login_state(root, anonymous_markers, anchor=None):
    """登录态分类（纯函数，离线可测；v2.2.64 登录态前置，login_gate.py 消费）。

    树扫登录触发页（典型「我的」页）：匿名标记文本命中（「登录/注册」按钮形态，
    markers 为全等文本集）→ 'anonymous'；已登录锚点（anchor 的 id/key/text 任一，
    id 与 key 双字段都认）→ 'logged_in'；两者
    并存取 anonymous（保守——宁多走一次登录链不假绿「已登录」）；都无 → 'unknown'。"""
    anchor = anchor or {}
    a_id, a_key, a_text = anchor.get("id"), anchor.get("key"), anchor.get("text")
    markers = set(anonymous_markers or ())
    state = "unknown"
    for node, _parent in iter_tree_nodes(root):
        a = node.get("attributes") or {}
        text = (a.get("text") or "").strip()
        if text and text in markers:
            return "anonymous"
        if state != "anonymous" and (
                (a_id and (a.get("id") == a_id or a.get("key") == a_id))
                or (a_key and (a.get("id") == a_key or a.get("key") == a_key))
                or (a_text and text == a_text)):
            state = "logged_in"
    return state


class LoginStatePreempted(Exception):
    """v2.2.98 anonymous 用例启动探测：已登录致检测目标消失（C 层兜底）。

    用户裁决 2026-10-14（登录流模型简化）的执行侧信号：run 含 anonymous 检测
    用例（检测目标=登录墙/未登录态 UI）而设备已登录——检测目标被用户登录行为
    消灭。由 HypiumCaseRunner.assert_anonymous_state 抛出（归因落盘先行：
    fail_case_login_state_preempted）；生成脚本 except 分支接住打印
    CASE_PREEMPTED 后经 finally runner.close() 正常收尾（同 FormUnreachable →
    skip_case 模式，但本例计 **fail 进分母**——与 login_wall 方向对称：一个是
    该登录没登录，一个是该匿名没匿名）。"""

    def __init__(self, state: str = "logged_in", trigger_desc: str = ""):
        super().__init__(f"已登录态（{state}）致 anonymous 检测目标消失")
        self.state = state
        self.trigger_desc = trigger_desc


class HypiumCaseRunner(HypiumOperations):
    """单用例执行器：一个实例对应一个用例目录，负责捕获与归档。"""

    def __init__(self, device_sn: str, case_dir: str, app_package: str,
                 app_ability: str, log_level: str = "info",
                 auto_clear_popups: bool = True, auto_ensure_app_alive: bool = True,
                 auto_clear_login: bool = True, expect_logged_in: bool = False):
        # v2.2.33：app_ability 改必填（原默认 "EntryAbility"）——入口 ability 名不可假设
        # （EvalWeather/EvalExercise 的 mainElement 是 PhoneAbility，默认值生成必败脚本）；
        # 调用方一律显式传值（script_template 占位符→app-meta.json、init_device 探测
        # 〔v2.0 旧入口，v2.2.44 移 references/archives/〕、
        # gen_cases 显式传参，现有调用方零依赖默认值）。缺失即报错防静默回退。
        if not app_ability:
            raise ValueError(
                "app_ability 必填：入口 ability 名须来自 app_meta.py 落盘的 app-meta.json"
                "（module.json5 mainElement 发现，不假设 EntryAbility——v2.2.33）")
        self.device_sn = device_sn
        self.case_dir = os.path.abspath(case_dir)
        self.app_package = app_package
        self.app_ability = app_ability
        self.device_registry_path = Path(__file__).resolve().parents[2] / "references" / "device-registry.json"
        # 弹窗自动治理开关（v2.2.21）：以启动弹窗为检测目标的用例置 False 自保
        self.auto_clear_popups = auto_clear_popups
        # 登录类治理细粒度开关（v2.2.64 登录态前置）：loginState=anonymous 的用例置
        # False——登录面板就是检测目标（UX-H-05 登录弹窗/ADAPT 登录页适配），治理
        # 只跳登录类（含 protocol_check）；privacy/权限/广告照清——bm clean 置匿名态
        # 后首启隐私弹窗仍会被清掉，不挡登录页导航
        self.auto_clear_login = auto_clear_login
        # 默认登录态标记（v2.2.64）：loggedIn 用例由生成器置 True——治理撞上登录墙
        # 时打印 LOGIN_WALL_APPEARED（默认登录的世界里=登录态丢失/token 过期的异常
        # 信号，不静默清掉；自动处置照旧，证据在 popup_events.json）
        self.expect_logged_in = expect_logged_in
        # 前台存活校验开关（v2.2.23 B5）：每捕获点前 aa dump 前台包名探测，非目标
        # → 幂等重拉；探测失败写 null 判定侧软放行。开销 ~0.3s/捕获点
        self.auto_ensure_app_alive = auto_ensure_app_alive
        self.shot_dir = os.path.join(self.case_dir, "screenshots")
        self.tree_dir = os.path.join(self.case_dir, "layout_trees")
        # 弹窗治理证据归档目录（不注册 captures.json，判定主输入与报告画廊不消费）
        self.popups_dir = os.path.join(self.case_dir, "popups")
        # 判定产物目录（v2.2.25 审计①：纳入重跑清理范围，见 _clear_previous_round）
        self.judgments_dir = os.path.join(self.case_dir, "judgments")
        for d in (self.shot_dir, self.tree_dir, self.popups_dir):
            os.makedirs(d, exist_ok=True)
        self.captures_file = os.path.join(self.case_dir, "captures.json")
        self.popup_events_file = os.path.join(self.case_dir, "popup_events.json")
        self.result_file = os.path.join(self.case_dir, "result.json")
        # v2.2.61：滑动信号日志（_sig 双写落盘）——注册为实例路径以便重跑轮清理
        self.swipe_signals_file = os.path.join(self.case_dir, "swipe_signals.log")
        # 调试轮覆盖语义：修复循环（≤4 轮）每轮重跑时清空上一轮全部产物——首轮成功即定稿，
        # 后续重跑整轮覆盖历史截图/布局树，captures.json 只反映最新一轮。避免上一轮改名/
        # 多拍的旧文件残留进判定输入（judgments 无中生有的对照物）与报告截图画廊。
        # eval-v2 H1 补充：captures.json 本身也要清（旧实现只清两个目录，残留记录指向
        # 已被清掉的文件，判定输入出现幽灵截图引用）。
        # v2.2.25 审计①（P0）：judgments/ 与 result.json 也纳入清理——重执行=新证据=
        # 旧判定作废。不清时 v2.2.24 默认断点续判会对着新一轮截图原样复用上一轮判定，
        # 修复循环在判定层被架空（4 轮预算永远无法翻转结论）；skip_case 的 SKIP_KEEP
        # 护栏曾因此保留指向已清空证据的幽灵 result，一并自愈。
        self._clear_previous_round()
        self.captures = []
        self.driver = UiDriver.connect(device_sn=device_sn)
        self._seq = 0
        # 软件开合痕迹标记（v2.2.28）：本 runner 生命周期内动过 4607 开合 →
        # close() 复原展开态（G2 用例间形态泄漏防护：折叠态残留会被后续用例继承）
        self._fold_switched = False
        # 设备类型缓存（v2.2.30 旋转策略）：device_gate 探测+分类，懒加载一次
        # （仅 try_rotate 真需要旋转时才探测——竖屏用例早退路径零探测成本）
        self._device_class_cache = None
        # 旋转锁记忆（v2.2.54）：run 根 rotation-lock-memory.json（case_dir 须为
        # {run}/cases/{case_id} 布局，@wide/@std 实例目录同规——basename(parent)==
        # 'cases' 才识别，否则 _rot_memo_path=None 记忆禁用=逐例实测的旧行为）。
        # 不进 _clear_previous_round（run 级而非用例级——4 轮修复循环的 2-4 轮
        # 重跑不该重新付费实测同一把锁）。
        self._rot_memo_path = None
        _parent = os.path.dirname(self.case_dir)
        if os.path.basename(_parent) == "cases":
            self._rot_memo_path = os.path.join(
                os.path.dirname(_parent), ROTATION_LOCK_MEMORY_FILE)
        self._rot_memo = None        # 懒加载 {"entries": [...]}，读失败=空记忆
        self._page_key_cache = None  # rotation_page_key 结果缓存（case.json 只读一次）

    def _clear_previous_round(self):
        """重跑轮清空上一轮全部产物（截图/布局树/弹窗证据/捕获注册/判定产物）。

        首轮执行时目录多为空或不存在，近似 no-op。不重新执行脚本的流程（--run-dir
        重放判定）不构造 runner，judgments 不受影响——断点续判只信任「本轮捕获物
        定稿后落盘」的判定；独立UX Skill的复用规则以其公开契约为准。"""
        for d in (self.shot_dir, self.tree_dir, self.popups_dir):
            for f in os.listdir(d):
                fp = os.path.join(d, f)
                if os.path.isfile(fp):
                    os.remove(fp)
        if os.path.isdir(self.judgments_dir):
            for f in os.listdir(self.judgments_dir):
                fp = os.path.join(self.judgments_dir, f)
                if os.path.isfile(fp):
                    os.remove(fp)
        for f in (self.captures_file, self.popup_events_file, self.result_file,
                  self.swipe_signals_file, os.path.join(self.case_dir, "execution-receipt.json")):
            if os.path.isfile(f):
                os.remove(f)

    # ------------------------------------------------------------------ 基础
    def close(self):
        """保存登录墙归因、恢复设备形态并关闭连接；下条用例负责冷启动。"""
        pending = getattr(self, "_login_wall_pending", None)
        if pending:
            name, words = pending
            try:
                self.fail_case_login_wall(
                    f"目标页「{name}」被登录墙阻挡（{words}）——登录治理未成功，"
                    "用例按未登录受阻计 fail（计入分母）", words)
            except Exception as exc:  # 归因落盘失败不阻断收尾
                print(f"LOGIN_WALL_FILE_FAIL: 归因落盘异常 {exc}")
            self._login_wall_pending = None
        try:
            if self._fold_switched:
                if self.set_fold_state("expanded"):
                    print("FOLD_RESTORED: 已复原展开态（防用例间形态泄漏）")
                else:
                    print("FOLD_RESTORE_FAIL: 展开态复原未确认——后续用例注意开合态继承")
        finally:
            self.driver.close()

    def record_execution(self, status, reason=""):
        """记录实际脚本终态，供清单核对；执行完成不等于UX通过。"""
        if status not in ("executed", "blocked", "failed"):
            raise ValueError("未知执行终态")
        record = {"status": status, "reason": reason,
                  "device_sn": self.device_sn,
                  "finished_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                  "capture_count": len(self.captures)}
        with open(os.path.join(self.case_dir, "execution-receipt.json"), "w", encoding="utf-8") as f:
            json.dump(record, f, ensure_ascii=False, indent=2)


    def start_app(self, wait_sec: float = 3.0, home_anchor_key: str = None, anchor_timeout: float = 25.0,
                  back_to_anchor: bool = False) -> bool:
        """启动应用 + 弹窗治理收尾（v2.2.21 起为薄包装，v2.2.22 B11 起返回布尔）。

        原「温和拉起」逻辑整体在 _start_app()（语义不变）；本公开入口在启动
        收尾统一追加 clear_popups()（auto_clear_popups=False 可关——以启动弹窗
        为检测目标的用例自保）。模板与全部存量脚本的统一入口都是 start_app()，
        弹窗治理因此对存量脚本追溯生效（lib 是运行时导入，改 lib 即生效）。
        返回 True = 锚点命中或 aa dump 确认前台；False = 前台确认失败（不抛错，
        导航链首步断言给出带语义的失败信息，外层修复循环可据此分诊）。
        """
        ok = self._start_app(wait_sec, home_anchor_key, anchor_timeout, back_to_anchor)
        if self.auto_clear_popups:
            self.clear_popups()
        return ok

    def _start_app(self, wait_sec: float = 3.0, home_anchor_key: str = None, anchor_timeout: float = 25.0,
                   back_to_anchor: bool = False):
        """温和拉起：aa start 幂等（已运行则切前台，已退出则冷启动）。

        此方法仅拉起应用；每用例冷启动由 reset_to_home() 负责。
        「上轮残留中间态污染导航」的担忧由锚点驱动回首页兜底：锚点不在时
        在应用内 BACK 逐级退出（限次防退穿），锚点出现即停；退出过头到了
        桌面则下一次 aa start 恰好走「桌面冷启动」的干净路径。

        back_to_anchor（默认 False，真机实测修正）：盲 BACK 仅在确知「应用
        已加载完但停在残留子页」时安全——冷启动窗口期（splash/Index）前台
        就是本应用，此时 BACK 直接把启动中的进程杀死（XYAO-W00 横屏冷启动
        >3s，旧逻辑 4 连 back 必杀）。每用例由 reset_to_home() 冷启动，默认关闭；确有深页残留场景的调用方显式 opt-in。
        超时前以幂等 aa start 重拉自愈（≤2 次，覆盖慢冷启动/启动竞态）。
        v2.2.22 B11：返回布尔；无锚点/超时路径经 aa dump 前台确认（app_foreground），
        「前台被占/未运行」兜底重拉一次——不 force-stop（窗口栈安全，见 close() 注释）。"""
        from hypium import BY
        self.wake_device()
        self._aa_start()
        if not home_anchor_key:
            self.driver.wait(int(wait_sec))
            return self._confirm_foreground()
        self.driver.wait(3)  # 冷启动首帧窗口
        deadline = anchor_timeout
        waited = 3.0
        backs = 0
        restarts = 0
        while waited < deadline:
            try:
                if self.driver.find_component(BY.key(home_anchor_key)):
                    self.driver.wait(1)  # 锚点出现后再稳 1s，等首帧绘制完
                    return True
            except Exception:
                pass
            if back_to_anchor and backs < 4:  # 残留页面：应用内 BACK 逐级退出，锚点出现即停
                self.driver.press_back()
                backs += 1
                self.driver.wait(2)
                waited += 2
                continue
            if restarts < 2 and waited > 8:  # 慢冷启动/启动竞态自愈：aa start 幂等重拉
                self._aa_start()
                restarts += 1
                self.driver.wait(3)
                waited += 3
                continue
            self.driver.wait(2)
            waited += 2
        # 超时：不再抛错，交由导航链首步断言给出带语义的失败信息；
        # v2.2.22 B11：前台确认区分「应用已前台（加载慢/锚点 key 失效）」vs「前台被占」
        self.driver.wait(int(wait_sec))
        return self._confirm_foreground(anchor_missed=True)

    def _aa_start(self):
        for attempt in range(2):
            try:
                self.driver.start_app(self.app_package, self.app_ability)
                break
            except Exception:
                # BMS 瞬态错误（如 ability not installed）退避重试一次
                if attempt == 1:
                    raise
                self.driver.wait(3)

    def app_foreground(self):
        """被测包是否前台（v2.2.22 B11）：hdc shell aa dump -l 解析 mission 列表里目标
        bundle 的 state。返回 True/False/None（命令失败或格式不认识 → None，保守放行）。
        格式实证（2PR6R23C02001240，2026-09-22）：AbilityRecord 块内 bundle name [x]
        与 state #FOREGROUND|BACKGROUND 配对。仅 start_app 无锚点/超时路径调用，
        锚点命中的正常路径零开销。v2.2.23：解析逻辑下沉 foreground_package()（B5
        捕获点校验复用），本方法语义不变。"""
        ok, fg = self.foreground_package()
        if not ok:
            return None
        return fg == self.app_package

    def foreground_package(self):
        """当前前台包名（v2.2.23 B5/A9）：aa dump -l 找 state #FOREGROUND 的 bundle。

        返回 (ok, bundle)：ok=False=命令失败/格式不认识（bundle 恒 None，判定侧软
        放行兼容历史数据）；ok=True 时 bundle=前台包名（mission 全 BACKGROUND、无
        前台记录 → None）。"""
        try:
            r = subprocess.run(["hdc", "-t", self.device_sn, "shell", "aa", "dump", "-l"],
                               capture_output=True, text=True, timeout=10,
                               encoding="utf-8", errors="replace")
            out = r.stdout or ""
        except Exception:
            return False, None
        if "bundle name [" not in out:
            return False, None
        fg, parsed = None, 0
        for blk in re.split(r"AbilityRecord ID #\d+", out)[1:]:
            m = re.search(r"bundle name \[(.+?)\]", blk)
            s = re.search(r"state #(FOREGROUND|BACKGROUND)", blk)
            if not (m and s):
                continue
            parsed += 1
            if s.group(1) == "FOREGROUND":
                fg = m.group(1)
        if not parsed:
            return False, None
        return True, fg

    def _confirm_foreground(self, anchor_missed: bool = False) -> bool:
        """前台确认 + 兜底重拉（v2.2.22 B11）：非前台（被占/未运行）→ 幂等 aa start
        重拉一次再确认；探测不可用 → 保守 True（旧语义，导航链兜底）。"""
        fg = self.app_foreground()
        if fg is True:
            if anchor_missed:
                print("START_TIMEOUT: 锚点未现但应用已前台（加载慢/锚点 key 失效）——交导航链首步断言")
            return True
        if fg is False:
            print(f"START_CHECK: 前台非 {self.app_package}（被占/未运行）——幂等重拉一次"
                  f"（不 force-stop，窗口栈安全）")
            self._aa_start()
            self.driver.wait(3)
            return self.app_foreground() is True
        print("START_CHECK: 前台不可探测（aa dump 不可解析）——交导航链首步断言")
        return True

    def _ensure_app_alive(self):
        """B5 捕获点前台校验（v2.2.23）：判定层 App 假数据源头拦截。

        清单原案「树根包名校验」实证不可行——UiTree dump 根节点无 package/
        bundleName 属性（run-213100 存档佐证），改为 aa dump 前台包名（B11 解析
        复用）。返回 (foreground_package, re_pulled)：
        - 目标前台 → (app_package, False)（快路径，正常零额外等待）
        - 非目标 → 幂等 aa start 重拉一次（不 force-stop）→ 成功 (app_package,
          True)；仍非目标 → (实际前台包名, False)——如实记录，判定侧 blocked
        - 探测不可用 → (None, False)——判定侧软放行（兼容旧环境/历史数据）
        App 稳定性问题（疑似关弹窗误退/滚动触发手势，run-213100 3 用例实证）
        由重拉自愈或判定侧 blocked 显性化，桌面截图不再静默进判定。"""
        ok, fg = self.foreground_package()
        if not ok:
            return None, False
        if fg == self.app_package:
            return self.app_package, False
        print(f"APP_ALIVE_CHECK: 前台非 {self.app_package}（{fg or '无前台记录'}）——幂等重拉一次")
        self._aa_start()
        self.driver.wait(3)
        ok2, fg2 = self.foreground_package()
        if ok2 and fg2 == self.app_package:
            return self.app_package, True
        return (fg2 if ok2 else None), False

    def skip_case(self, kind: str, reason: str) -> dict:
        """B4 环境受阻 → result.json 落盘（v2.2.23 格式，llm_judge summary 兼容）。

        v2.2.34 口径（用户裁决 2026-09-28）：形态不可达（kind=form_unreachable）
        = 执行链错误——execution_status=error、检测项 verdict=error、计入通过率
        分母（llm_judge/report_builder 聚合层同口径，旧 env_mismatch 产物按
        env_block.kind 兼容重分类）；其余 kind 仍为 env_mismatch/blocked 不进
        分母。v2.2.47 分型扩展（FORM_ERROR_KINDS）：rotation_locked_by_app
        （app 锁定方向=真实发现）同样 error 计入分母；rotation_channel_dead /
        assist_timeout 为 blocked 不进分母（前者待人工复核——禁止下不可达
        结论）。执行受阻时不调用独立UX Skill。防覆写护栏同 device_gate：
        已有判定产物（total 键）时拒绝覆盖——数据完整性优先。"""
        rf = os.path.join(self.case_dir, "result.json")
        if os.path.isfile(rf):
            try:
                with open(rf, encoding="utf-8") as f:
                    prev = json.load(f)
                if "total" in prev:
                    print(f"SKIP_KEEP: {os.path.basename(self.case_dir)} 已有判定结果，不覆写")
                    return prev
            except (json.JSONDecodeError, OSError):
                pass  # 损坏的旧文件 → 允许覆盖
        is_form_err = kind in FORM_ERROR_KINDS
        # v2.2.47 分型文案（item_name 进 03/04 报告，按 kind 分流）
        if kind == "rotation_locked_by_app":
            item_name = "真实发现（应用锁定方向·error·计入分母）"
            advice = ("真实发现（error·应用方向锁定）——被测 app 在该形态不支持目标"
                      "朝向（DMS 已转/标定实证、app 层拉回）：按产品缺陷流转，"
                      "非环境问题")
        elif kind == "rotation_channel_dead":
            item_name = "旋转通道无回执（blocked·待人工复核·不进分母）"
            advice = ("通道无回执（blocked·待人工复核）——无法归因 app vs 设备层，"
                      "禁止下「不可达」结论；建议人工复现旋转后登记 form_tables "
                      "再重跑")
        elif kind == "assist_timeout":
            item_name = "人工辅助超时（blocked·不进分母）"
            advice = "人工辅助超时（blocked）——设备在场人工旋转亦未达成，复核设备态"
        else:
            item_name = ("执行错误（形态不可达·error·计入分母）" if is_form_err
                         else "环境受阻（blocked·不进分母）")
            advice = ("执行错误（error·形态不可达）——补采建议：确认设备物理形态可达"
                      "（折叠态不可软旋转/换平板复测）/App 存活后重跑本用例"
                      if is_form_err else
                      "证据不可判（blocked）——补采建议：确认设备物理形态可达"
                      "（折叠态不可软旋转）/App 存活后重跑本用例")
        summary = {
            "case_dir": self.case_dir,
            "execution_status": "error" if is_form_err else "env_mismatch",
            "total": 1, "passed": 0, "failed": 0, "skipped": 0, "blocked": 1,
            "audit_warnings": 0, "success": False,
            "env_block": {"kind": kind, "reason": reason},
            "tokens": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
            "results": [{
                "item_id": "__env_block__",
                "item_name": item_name,
                "verdict": "error" if is_form_err else "blocked",
                "blocked_kind": kind,
                "reason": reason,
                "advice": advice,
                "issues": [], "checks": [], "model": "-",
            }],
        }
        with open(rf, "w", encoding="utf-8") as f:
            json.dump(summary, f, ensure_ascii=False, indent=2)
        return summary

    def fail_case_login_wall(self, reason: str, wall_words=None) -> dict:
        """v2.2.93 未登录受阻 → result.json 落 fail（计入通过率分母，用户裁决
        2026-10-13）。

        语义：目标页因登录墙不可达且登录治理（一键登录/探索循环）未成功——
        用例**计为 fail**（execution_status=executed、verdict=fail、failed=1），
        与 skip_case（blocked 不进分母）严格区分：用户在装后登录提醒门
        （login_gate --prompt）确认未登录属用户自担行为，执行链如实归因
        「因未登录未通过」。该执行归因由一多保留，不送入独立UX判定。防覆写护栏同 skip_case：已有判定
        产物（total 键）拒绝覆盖；一次性护栏（本用例只落一次）。"""
        if getattr(self, "_login_wall_filed", False):
            return getattr(self, "_login_wall_summary", {})
        rf = os.path.join(self.case_dir, "result.json")
        if os.path.isfile(rf):
            try:
                with open(rf, encoding="utf-8") as f:
                    prev = json.load(f)
                if "total" in prev:
                    print(f"LOGIN_WALL_KEEP: {os.path.basename(self.case_dir)} "
                          f"已有判定结果，不覆写")
                    self._login_wall_filed = True
                    self._login_wall_summary = prev
                    return prev
            except (json.JSONDecodeError, OSError):
                pass  # 损坏的旧文件 → 允许覆盖
        try:
            self._capture_diagnostic("login_wall_fail", purpose="未登录受阻取证（fail·计入分母）",
                         form="")
        except Exception:
            pass  # 截图失败不阻断归因落盘
        summary = {
            "case_dir": self.case_dir,
            "execution_status": "executed",
            "total": 1, "passed": 0, "failed": 1, "skipped": 0, "blocked": 0,
            # 对齐 v2.2.61/63 判定 summary 形态（llm_judge --case-dir 打印与
            # 聚合层严格取键；归因项不属于中断/页面不符，恒 0）
            "interrupted": 0, "page_mismatch": 0,
            "audit_warnings": 0, "success": False,
            "login_wall": {"reason": reason,
                           "wall_words": list(wall_words or [])},
            "tokens": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
            "results": [{
                "item_id": "__login_wall__",
                "item_name": "未登录受阻（fail·计入分母）",
                "verdict": "fail",
                "blocked_kind": "login_wall",
                "reason": reason,
                "advice": ("未登录受阻（fail·计入分母）——目标页被登录墙阻挡且登录"
                           "治理未成功。装后登录提醒门（login_gate --prompt）确认时"
                           "未登录属用户自担（证据：login-receipt.json "
                           "state_at_confirm）；重跑建议：设备完成登录后重跑本用例"),
                "issues": [], "checks": [], "model": "-",
            }],
        }
        with open(rf, "w", encoding="utf-8") as f:
            json.dump(summary, f, ensure_ascii=False, indent=2)
        self._login_wall_filed = True
        self._login_wall_summary = summary
        print(f"LOGIN_WALL_FAIL_FILED: {os.path.basename(self.case_dir)} "
              f"→ fail（未登录受阻·计入分母，v2.2.93）")
        return summary

    def assert_anonymous_state(self, anonymous_markers=None, logged_in_anchor=None,
                               trigger_desc: str = "") -> str:
        """v2.2.98 C 层兜底：anonymous 用例启动登录态断言（1.5 提醒门的机器侧镜像）。

        用户裁决 2026-10-14（登录流模型简化）：登录/不登录都是用户行为——装后
        提醒门（login_gate --prompt，v2.2.98 双向化）已提醒「保持未登录」，用户
        仍登录属自担；anonymous 用例的检测目标（登录墙/未登录态 UI）已被登录
        行为消灭，静默假绿不可接受 → 与 login_wall 对称口径归因 fail（计入
        通过率分母）。本方法只分类**当前树**（login-spec trigger 链由生成
        脚本在调用前物化执行），语义：logged_in → fail 归因落盘 +
        raise LoginStatePreempted；anonymous/unknown 放行（unknown 不猜测，
        与 device_gate unknown 口径一致）。首次判 logged_in 后 2s 复测一次
        防半渲染抖动（与 login_gate --state 单发口径相比多了防假阳栅栏）。

        幂等护栏同 fail_case_login_wall：本用例只落一次归因。"""
        try:
            root = self.dump_tree()
        except Exception as exc:  # noqa: BLE001 树 dump 失败不猜态，放行
            print(f"LOGIN_ANON_PROBE_TREE_FAIL: {exc}——探测树失败，unknown 放行"
                  f"（不猜测，v2.2.98）")
            return "unknown"
        state = classify_login_state(root, anonymous_markers or [], logged_in_anchor)
        if state == "logged_in":
            time.sleep(2)  # 防半渲染抖动：锚点挂载期单发误判假阳
            try:
                state = classify_login_state(
                    self.dump_tree(), anonymous_markers or [], logged_in_anchor)
            except Exception:  # noqa: BLE001 复测失败维持首判
                pass
        if state != "logged_in":
            print(f"LOGIN_ANON_PROBE_OK: 登录态={state}——anonymous 检测目标有效，放行")
            return state
        self.fail_case_login_state_preempted(state, trigger_desc)
        raise LoginStatePreempted(state, trigger_desc)

    def fail_case_login_state_preempted(self, state: str,
                                        trigger_desc: str = "") -> dict:
        """v2.2.98 anonymous 启动探测：已登录致检测目标消失 → result.json 落
        fail（计入通过率分母，用户裁决 2026-10-14 登录流模型简化·C 层兜底）。

        语义：run 含 anonymous 检测用例（检测目标=登录墙/未登录态 UI）而设备
        已登录——检测目标被用户登录行为消灭，静默假绿不可接受，按「已登录致
        检测目标消失」归因 **fail 计入通过率分母**（与 fail_case_login_wall
        同口径严格对称：方向相反、记账一致）。该执行归因由一多保留，不送入独立UX判定。防覆写护栏同 login_wall：已有判定产物（total 键）拒绝
        覆盖；一次性护栏（本用例只落一次）。"""
        if getattr(self, "_login_preempt_filed", False):
            return getattr(self, "_login_preempt_summary", {})
        rf = os.path.join(self.case_dir, "result.json")
        if os.path.isfile(rf):
            try:
                with open(rf, encoding="utf-8") as f:
                    prev = json.load(f)
                if "total" in prev:
                    print(f"LOGIN_PREEMPT_KEEP: {os.path.basename(self.case_dir)} "
                          f"已有判定结果，不覆写")
                    self._login_preempt_filed = True
                    self._login_preempt_summary = prev
                    return prev
            except (json.JSONDecodeError, OSError):
                pass  # 损坏的旧文件 → 允许覆盖
        try:
            self._capture_diagnostic("login_preempt_fail",
                         purpose="已登录致检测目标消失取证（fail·计入分母）", form="")
        except Exception:
            pass  # 截图失败不阻断归因落盘
        summary = {
            "case_dir": self.case_dir,
            "execution_status": "executed",
            "total": 1, "passed": 0, "failed": 1, "skipped": 0, "blocked": 0,
            # 对齐 v2.2.61/63 判定 summary 形态（聚合层严格取键；归因项不属于
            # 中断/页面不符，恒 0）
            "interrupted": 0, "page_mismatch": 0,
            "audit_warnings": 0, "success": False,
            "login_state_preempted": {"state": state,
                                      "trigger_desc": trigger_desc},
            "tokens": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
            "results": [{
                "item_id": "__login_state_preempted__",
                "item_name": "已登录致检测目标消失（fail·计入分母）",
                "verdict": "fail",
                "blocked_kind": "login_state_preempted",
                "reason": (f"anonymous 检测用例启动探测到登录态 {state}——检测目标"
                           f"（登录墙/未登录态 UI）已被登录行为消灭"),
                "advice": ("已登录致检测目标消失（fail·计入分母）——run 含 "
                           "anonymous 检测用例而设备处于已登录态：装后提醒门"
                           "（login_gate --prompt，v2.2.98 双向）已提示「保持未"
                           "登录」，用户仍登录属自担（证据：login-receipt.json "
                           "state/state_at_confirm）；重跑建议：设备退出登录后"
                           "重跑本用例，或手动 login_gate --anonymous-reset 置态"
                           "（非 canonical，注意 bm clean 清应用数据）"),
                "issues": [], "checks": [], "model": "-",
            }],
        }
        with open(rf, "w", encoding="utf-8") as f:
            json.dump(summary, f, ensure_ascii=False, indent=2)
        self._login_preempt_filed = True
        self._login_preempt_summary = summary
        print(f"LOGIN_PREEMPT_FAIL_FILED: {os.path.basename(self.case_dir)} "
              f"→ fail（已登录致检测目标消失·计入分母，v2.2.98）")
        return summary

    # ------------------------------------------------------------- 弹窗治理
    def clear_popups(self, max_rounds: int = 5, settle_sec: float = 1.5,
                     login_completion: bool = False) -> int:
        """弹窗自动治理：权限类点同意，广告/营销类点关闭或跳过；登录类分策
        （协议勾选框→一键登录→确认链，v2.2.64 三段编排；无一键登录有暂不→点暂不；
        只剩手动键→LOGIN_ASSIST 人工辅助）；更新/评分/通知/实名类点否定键（v2.2.50）。

        v2.2.70 login_completion（登录收尾状态机）：True = 本调用即登录收尾语境
        （login_gate --ensure 主动登录）；且点过 one_tap 后自动置 LOGGING_IN——
        auth_chain/account_row 词表激活，一键登录后不论出现系统授权页（同意并
        继续/允许）、提示弹窗（确认/确定/好的/知道了）、账号选择页（掩码行）
        均自动处置，轮式循环直至锚点命中或轮次/自愈用尽（账号选错行、协议
        勾选漏勾由 stuck 留痕承接，LOGIN_ASSIST 混合模式由 login_gate 编排）。

        每轮：dump 布局树 → scan_popup_actions 分类 → 清理前证据归档 → 点击
        （key → text → bounds 中心坐标兜底）→ 等待 → 重扫，循环处理链式弹窗
        （同意一条隐私声明后下一条接着弹；登录面板：勾协议→点一键登录→点确认
        天然三段链——protocol_check priority 1 先于 one_tap 2）。点击未生效
        （隐私长文需滚到底解锁「同意」）时在弹窗内上滑一次自愈重试；轮次用尽
        仍有残留只告警 POPUP_REMAINING（v2.2.64 起打印候选 kind/文本/bounds，
        词表 miss 可从控制台直接确诊），不抛错——治理是清障不是断言。

        v2.2.64 登录态前置语义：auto_clear_login=False（anonymous 用例）时登录类
        零动作（含 LOGIN_ASSIST——匿名标记就是检测目标）；expect_logged_in=True
        （loggedIn 用例）时撞登录墙打印 LOGIN_WALL_APPEARED 异常信号——默认登录
        的世界里登录墙=登录态丢失，自动处置照旧但绝不静默。

        证据归档：每轮清理前截图 popups/round_N.jpeg + 树快照 popups/_scan_N.json
        + popup_events.json 事件记录（时间/分类/key/文本/bounds/动作；v2.2.64 增
        stuck/assist_timeout 零动作留痕——扫描到但没动作的，事件文件可确诊）。
        均不注册 captures.json——判定主输入与报告画廊不消费，仅供事后审计。

        禁区（防误清检测目标）：以弹窗为捕获目标的步骤（UX-H-05 弹窗检测、
        ADAPT 弹窗适配类）之前禁止调用——本方法不挂 capture() 即为保住
        「触发→捕获→关闭」证据链；显式调用只允许发生在「导航被弹窗阻挡」时。

        返回执行的点击动作数。
        """
        events = []
        clicks = 0
        prev_sig = None
        healed_sig = None
        assisted = False
        wall_reported = False
        logging_in = login_completion  # v2.2.70 收尾语境（点过 one_tap 后自动续期）
        self.last_login_tapped = False
        self.last_login_stuck = False
        self.last_login_explore = None  # v2.2.91 弹窗探索明细（login_gate 写 receipt）
        for rnd in range(1, max_rounds + 1):
            try:
                w, h = self.driver.get_display_size()
                tree_file = os.path.join(self.popups_dir, "_scan_%d.json" % rnd)
                self.driver.UiTree.dump_to_file(tree_file)
                with open(tree_file, encoding="utf-8") as f:
                    acts = scan_popup_actions(json.load(f), w, h,
                                              logging_in=logging_in)
            except Exception as e:
                print("POPUP_SCAN_ERR: %s（本轮治理中止）" % e)
                break
            if not self.auto_clear_login:
                # anonymous 用例：登录类（含 protocol_check 与 LOGIN_ASSIST 路径）
                # 零动作——登录面板是检测目标；其余类照常治理
                acts = [a for a in acts if a["kind"] != "login"]
            if not acts:
                break
            # v2.2.50：手动登录信号绝不点击——只剩信号时转 LOGIN_ASSIST 人工辅助
            clickables = [a for a in acts if a.get("subkind") != "manual_signal"]
            if not clickables:
                if assisted:
                    break  # 已辅助过一轮仍有手动信号：不再等待（超时已如实留痕）
                assisted = True
                sig_texts = sorted({a["text"] or a["key"] for a in acts})
                events.append({
                    "round": rnd,
                    "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
                    "kind": "login", "key": "", "text": ";".join(sig_texts),
                    "bounds": None, "via": "assist", "action": "assist_manual",
                    "evidence": None,
                    "tree": os.path.relpath(tree_file, self.case_dir),
                })
                if self._assist_manual_login(sig_texts):
                    continue  # 人工完成，重扫（可能带出新的可自动处置弹窗）
                events.append({  # v2.2.64 零动作留痕：辅助超时/禁用，如实可审计
                    "round": rnd,
                    "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
                    "kind": "login", "key": "", "text": ";".join(sig_texts),
                    "bounds": None, "via": "assist", "action": "assist_timeout",
                    "evidence": None,
                    "tree": os.path.relpath(tree_file, self.case_dir),
                })
                break  # 超时/禁用：停止治理，登录墙由后续锚点等待自然失败承接
            act = clickables[0]
            # v2.2.64：默认登录的用例撞上登录墙 = 登录态丢失/token 过期异常信号——
            # 自动处置照旧，但控制台显性打印（一次调用至多一条，防刷屏），证据在事件文件
            if act["kind"] == "login" and self.expect_logged_in and not wall_reported:
                wall_reported = True
                print("LOGIN_WALL_APPEARED: 默认登录态下出现登录墙（登录态丢失或 token "
                      "过期——已自动处置，详见 popup_events.json；run 级应查 login-receipt）")
            sig = (act["kind"], act["key"], act["text"],
                   tuple(sorted(act["bounds"].items())) if act["bounds"] else None)
            if sig == prev_sig:
                # 上一轮点击未生效且弹窗未消：隐私长文未滚到底解锁「同意」——
                # 弹窗内上滑一次再重试；同一弹窗只自愈一次，仍卡住如实告警停手
                if healed_sig == sig:
                    print("POPUP_STUCK: %r 点击+自愈均未生效，停止治理（详见 popups/）"
                          % (act["text"] or act["key"]))
                    if act.get("subkind") == "one_tap":
                        self.last_login_stuck = True  # login_gate 据此转 ASSIST 混合模式
                        print("ONE_TAP_STUCK: 一键登录点击未生效——两因排查："
                              "① 面板协议勾选框未勾（protocol_check 词表 miss 时查 "
                              "popups/_scan_%d.json 的 checkbox 节点）；② Account Kit "
                              "安全组件不响应程序化点击（真机防劫持设计）——转 "
                              "LOGIN_ASSIST 混合模式：人点一下一键登录，授权链自动接管"
                              % rnd)
                    events.append({  # v2.2.64 零动作留痕：扫描到但卡死，事件文件可确诊
                        "round": rnd,
                        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
                        "kind": act["kind"], "key": act["key"], "text": act["text"],
                        "bounds": act["bounds"], "via": act["via"], "action": "stuck",
                        "evidence": None,
                        "tree": os.path.relpath(tree_file, self.case_dir),
                    })
                    break
                healed_sig = sig
                print("POPUP_HEAL: 点击未生效，弹窗内上滑解锁后重试（隐私长文）")
                self._swipe_inside_dialog(act["bounds"], h)
                self.driver.wait(1)
            prev_sig = sig
            try:  # 清理前证据归档（不进判定主输入）
                shot = os.path.join(self.popups_dir, "round_%d.jpeg" % rnd)
                self.driver.capture_screen(shot, in_pc=True)
            except Exception:
                shot = None
            events.append({
                "round": rnd,
                "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "kind": act["kind"],
                "key": act["key"],
                "text": act["text"],
                "bounds": act["bounds"],
                "via": act["via"],
                "action": ("click_check" if act.get("subkind") == "protocol_check"
                           else "click_confirm" if (act["kind"] == "permission"
                                                    or act.get("subkind") == "one_tap")
                           else "click_dismiss"),
                "evidence": os.path.relpath(shot, self.case_dir) if shot else None,
                "tree": os.path.relpath(tree_file, self.case_dir),
            })
            print("POPUP_DISMISSED: round=%d kind=%s via=%s key=%r text=%r bounds=%s"
                  % (rnd, act["kind"], act["via"], act["key"], act["text"], act["bounds"]))
            if act.get("subkind") == "one_tap":
                # v2.2.70：一键登录已点击 → 进入 LOGGING_IN 收尾语境（后续轮次
                # 授权链/提示确认/账号行词表激活，不论出现什么页面都处置到底）
                logging_in = True
                self.last_login_tapped = True
            clicked = self._click_popup_action(act)
            if clicked:
                clicks += 1
            if clicked and act.get("subkind") == "one_tap":
                # v2.2.91：一键登录（协议已勾选）后的取消/确定类弹窗 → 通用探索
                # 循环接管（取消→确定交替+登录态验证，先走无害路径）；4 次未成
                # 功=无法登录，停止登录治理（防授权链词表与探索结论打架）
                if not self._explore_post_one_tap_dialog():
                    break
            self.driver.wait(settle_sec)
            # v2.2.76 健康哨兵：本轮点过弹窗后应用死亡（聚合登录 SDK 崩溃类）→
            # recover_app 机械处方一次（aa start → bm clean 复位 → 再拉起）；
            # 恢复失败 break 不再空转——调用方按 app_crash 语义处置
            fg = self.app_foreground()
            if fg is False:
                print("POPUP_APP_DEAD: 弹窗处置后前台丢失——recover_app 处方执行")
                if not self.recover_app():
                    print("APP_CRASH_UNRECOVERABLE: bm clean 复位后仍不可达，治理中止")
                    break
        if events:
            with open(self.popup_events_file, "w", encoding="utf-8") as f:
                json.dump(events, f, ensure_ascii=False, indent=2)
            try:  # 收尾核验：仍有残留只告警不失败（治理非断言）
                w, h = self.driver.get_display_size()
                final_tree = os.path.join(self.popups_dir, "_scan_final.json")
                self.driver.UiTree.dump_to_file(final_tree)
                with open(final_tree, encoding="utf-8") as f:
                    remain = scan_popup_actions(json.load(f), w, h,
                                                logging_in=logging_in)
                if remain:
                    # v2.2.64：打印候选 kind/文本/位置——词表 miss 从控制台直接确诊，
                    # 不用翻树（弹窗方案层 3；最多列 5 个防刷屏）
                    cands = "; ".join(
                        "%s/%s@%s" % (a["kind"], a["text"] or a["key"] or "?",
                                      ("%d,%d" % (a["bounds"]["x1"], a["bounds"]["y1"]))
                                      if a["bounds"] else "-")
                        for a in remain[:5])
                    print("POPUP_REMAINING: %d 个未处置候选: %s（详见 popups/_scan_final.json）"
                          % (len(remain), cands))
            except Exception:
                pass
        return clicks

    def _assist_manual_login(self, sig_texts) -> bool:
        """LOGIN_ASSIST 人工辅助登录（v2.2.50，同 ROTATION_ASSIST 模式）：
        登录弹窗无一键登录/暂不键、只剩手动登录键时——控制台提示操作者上设备
        手动完成登录（或关闭弹窗），轮询树中登录信号消失后返回 True；
        超时（HYPIUM_LOGIN_ASSIST_TIMEOUT，默认 60s，0=关闭）返回 False 如实
        留痕——治理是清障不是断言，登录墙未过由后续锚点等待自然失败承接。"""
        raw = os.environ.get("HYPIUM_LOGIN_ASSIST_TIMEOUT", "60").strip()
        try:
            timeout_s = float(raw) if raw else 0.0
        except ValueError:
            timeout_s = 60.0
        if timeout_s <= 0:
            print("LOGIN_ASSIST_DISABLED: 检测到仅含手动登录键的弹窗 %r，"
                  "人工辅助关闭（HYPIUM_LOGIN_ASSIST_TIMEOUT=0），继续执行" % (sig_texts,))
            return False
        print("LOGIN_ASSIST: 请在设备上手动完成登录或关闭登录弹窗（检测到 %r），"
              "完成后自动继续，超时 %gs" % (sig_texts, timeout_s))
        deadline = time.time() + timeout_s
        n_auto = 0
        while time.time() < deadline:
            time.sleep(3)
            try:
                w, h = self.driver.get_display_size()
                tf = os.path.join(self.popups_dir, "_scan_assist.json")
                self.driver.UiTree.dump_to_file(tf)
                with open(tf, encoding="utf-8") as f:
                    root = json.load(f)
                rescan = scan_popup_actions(root, w, h, logging_in=True)
                # v2.2.70 混合模式（人点一下，剩下全自动）：先自动接管——人工已点
                # 一键登录/完成验证后弹出的系统授权页、提示弹窗、协议勾选由本循环
                # 处置（复用同一 dump，每轮至多一点一个，授权链优先级排序），
                # 再判「登录弹窗是否消失」，无递归无额外轮次
                autos = [a for a in rescan if a.get("subkind") != "manual_signal"]
                if autos:
                    a0 = autos[0]
                    print("LOGIN_ASSIST_AUTO: 自动接管授权链 %r（%s/%s）"
                          % (a0["text"] or a0["key"], a0["kind"], a0.get("subkind")))
                    self._click_popup_action(a0)
                    n_auto += 1
                elif not any(a.get("subkind") == "manual_signal" for a in rescan):
                    print("LOGIN_ASSIST_DONE: 登录弹窗已消失（人工处理完成；"
                          "本循环自动处置 %d 步）" % n_auto)
                    return True
            except Exception:
                pass  # 轮询期 dump 失败容忍，下一轮重试
        print("LOGIN_ASSIST_TIMEOUT: %gs 内人工未完成登录，如实继续（详见 popups/；"
              "本循环自动处置授权链 %d 步）" % (timeout_s, n_auto))
        return False

    # ------------------- v2.2.91 一键登录弹窗通用探索循环 -------------------
    @staticmethod
    def _tree_visible_texts(root) -> list:
        """树内全部非空可见文本（探索循环判定主输入，纯树判定不锚定 app 文案）。"""
        out = []

        def _walk(n):
            a = n.get("attributes") or {}
            t = (a.get("text") or "").strip()
            if t:
                out.append(t)
            for c in (n.get("children") or []):
                _walk(c)

        _walk(root)
        return out

    @staticmethod
    def _one_tap_panel_alive(texts) -> bool:
        """一键登录面板在场：一键登录键或掩码账号行（177***96）任一命中。"""
        return any(LOGIN_ONE_TAP_RE.match(t) for t in texts) or \
            any(LOGIN_ACCOUNT_ROW_RE.search(t) for t in texts)

    @staticmethod
    def _login_choice_dialog_alive(texts) -> bool:
        """取消/确定类选择弹窗在场：取消 与 确定/确认 成对出现（mock 登录桩/
        挽留/升级确认等皆命中，不限定弹窗标题与正文文案）。"""
        return "取消" in texts and ("确定" in texts or "确认" in texts)

    def _dump_login_explore_tree(self, tag) -> list:
        """dump 布局树落盘 popups/_login_explore_{tag}.json 并返回可见文本。"""
        tf = os.path.join(self.popups_dir, "_login_explore_%s.json" % tag)
        self.driver.UiTree.dump_to_file(tf)
        with open(tf, encoding="utf-8") as f:
            return self._tree_visible_texts(json.load(f))

    def _explore_post_one_tap_dialog(self, max_attempts: int = 4,
                                     verify_sec: float = 6.0) -> bool:
        """v2.2.91 通用一键登录弹窗探索循环（用户裁决 2026-10-13，全工程通用）。

        语境（全部满足才启用）：① 一键登录键已点击（三段链第 2 段完成）；② 协议
        勾选在前段已完成（protocol_check priority 1 先于 one_tap 2 天然保证）；
        ③ 之后出现取消/确定类选择弹窗——不限定弹窗文案与来源工程（mock 登录桩
        「是否先模拟登录成功」只是诱因之一：ExerciseAndFitness 实证一键登录 error
        后弹「温馨提示…是否先模拟登录成功？」需点确定，而 mock 词表只锚「确认」
        miss「确定」变体、授权链词表又会无差别抢点——均不可靠，故改通用探索）。

        策略（先走无害路径）：尝试序列 [取消, 确定, 取消, 确定]——每次点击后验证
        登录态，成功即停；面板回场（取消关掉弹窗）时重点一键登录重新唤出弹窗再
        点当轮键。成功 = 一键登录面板（一键登录键/掩码账号行）与选择弹窗全部从
        树中消失（系统授权页等非选择弹窗交还外层 LOGGING_IN 轮继续处置）；
        max_attempts（默认 4）耗尽仍未成功 → 无法登录，返回 False（clear_popups
        停止登录治理，login_gate 转 ASSIST/判 LOGIN_ENSURE_FAIL）。

        证据：每次尝试截图 popups/login_explore_N.jpeg + 树 _login_explore_N_before/
        _after.json，明细挂 self.last_login_explore（login_gate 写 login-receipt）。
        """
        plan = ("取消", "确定")
        self.last_login_explore = {"attempts": [], "ok": False,
                                   "max_attempts": max_attempts}

        def _state(tag):
            texts = self._dump_login_explore_tree(tag)
            return texts, self._one_tap_panel_alive(texts), \
                self._login_choice_dialog_alive(texts)

        for i in range(1, max_attempts + 1):
            key = plan[(i - 1) % 2]
            self.driver.wait(2)
            _, panel, dialog = _state("%d_before" % i)
            if not panel and not dialog:
                self.last_login_explore["ok"] = True  # 一键登录直接成功（无弹窗）
                print("LOGIN_EXPLORE_OK: 弹窗/面板均已消失（登录已达成，无需探索）")
                break
            attempt = {"seq": i, "plan_key": key, "resummoned": False,
                       "key_clicked": None, "panel_before": panel,
                       "dialog_before": dialog, "verdict": ""}
            # 竞态缓冲：一键登录刚点完，授权页/选择弹窗可能还在渲染——先等它
            # 出来（≤3 轮 ×2s）再谈「重新唤出」，防登录中途重复点一键登录
            if not dialog and panel:
                for _ in range(3):
                    self.driver.wait(2)
                    texts, panel, dialog = _state("%d_before" % i)
                    if dialog or not panel:
                        break
            if not panel and not dialog:
                self.last_login_explore["ok"] = True
                attempt["verdict"] = "login_ok_no_dialog"
                self.last_login_explore["attempts"].append(attempt)
                print("LOGIN_EXPLORE_OK: 登录已达成（无选择弹窗出现）")
                break
            # 取消关掉弹窗后面板回场 → 重新唤出：点一键登录（协议已勾选无需再勾）
            if not dialog and panel:
                texts = self._dump_login_explore_tree("%d_before" % i)
                one_tap_text = next(
                    (t for t in texts if LOGIN_ONE_TAP_RE.match(t)), "")
                if one_tap_text and self.click_if_exist(BY.text(one_tap_text)):
                    attempt["resummoned"] = True
                    self.driver.wait(3)
                    texts, panel, dialog = _state("%d_before" % i)
                    if not panel and not dialog:
                        self.last_login_explore["ok"] = True
                        attempt["verdict"] = "login_ok_on_resummon"
                        self.last_login_explore["attempts"].append(attempt)
                        print("LOGIN_EXPLORE_OK: 重新唤出一键登录后登录达成")
                        break
            # 当轮键缺席（弹窗单键变体）→ 按序取在场键；全无 → 如实失败进下轮
            texts = self._dump_login_explore_tree("%d_before" % i)
            click_key = key if key in texts else next(
                (k for k in ("取消", "确定", "确认") if k in texts), None)
            if not dialog or not click_key:
                attempt["verdict"] = "no_clickable"
                self.last_login_explore["attempts"].append(attempt)
                continue
            if not self.click_if_exist(BY.text(click_key)):
                attempt["verdict"] = "click_fail"
                self.last_login_explore["attempts"].append(attempt)
                continue
            attempt["key_clicked"] = click_key
            try:
                shot = os.path.join(self.popups_dir, "login_explore_%d.jpeg" % i)
                self.driver.capture_screen(shot, in_pc=True)
            except Exception:
                pass
            self.driver.wait(verify_sec)
            _, panel2, dialog2 = _state("%d_after" % i)
            ok_now = not panel2 and not dialog2
            attempt["verdict"] = "login_ok" if ok_now else "not_logged_in"
            self.last_login_explore["attempts"].append(attempt)
            print("LOGIN_EXPLORE: 第%d次 点%r → %s" % (i, click_key, attempt["verdict"]))
            if ok_now:
                self.last_login_explore["ok"] = True
                break
        if not self.last_login_explore["ok"]:
            print("LOGIN_EXPLORE_FAIL: %d 次取消/确定交替探索后登录态未达成"
                  "（无法登录——明细见 popups/_login_explore_*.json）" % max_attempts)
        return self.last_login_explore["ok"]

    def _click_popup_action(self, act: dict) -> bool:
        """点击弹窗动作目标：key 精准 → 文本 → bounds 中心坐标兜底。"""
        from hypium import BY
        try:
            if act["key"]:
                comp = self.driver.find_component(BY.key(act["key"]))
                if comp is not None:
                    comp.click()
                    return True
            if act["text"]:
                comp = self.driver.find_component(BY.text(act["text"]))
                if comp is not None:
                    comp.click()
                    return True
            b = act["bounds"]
            if b:
                self.driver.click(((b["x1"] + b["x2"]) // 2, (b["y1"] + b["y2"]) // 2))
                return True
        except Exception as e:
            print("POPUP_CLICK_ERR: %s" % e)
        return False

    def _swipe_inside_dialog(self, bounds: dict, screen_h: int):
        """弹窗内上滑（隐私长文滚到底解锁「同意」的自愈动作；无 bounds 时屏幕中央保守区）。"""
        if not bounds:
            w, h = self.driver.get_display_size()
            bounds = {"x1": int(w * 0.3), "y1": int(h * 0.35), "x2": int(w * 0.7), "y2": int(h * 0.55)}
        cx = (bounds["x1"] + bounds["x2"]) // 2
        cy = (bounds["y1"] + bounds["y2"]) // 2
        sy = max(cy, int(screen_h * 0.15))
        try:
            self.driver.swipe("UP", distance=25, start_point=(cx, sy), swipe_time=0.5)
        except Exception as e:
            print("POPUP_HEAL_ERR: %s" % e)


    def precondition_login(self, mine_entry: str = "我的",
                            login_trigger: str = None,
                            confirm_words: tuple = ("确定", "确认", "OK")) -> bool:
        """登录预置条件（v2.2.80）——在任何导航之前调用。

        流程：到我的页→检测登录态→未登录→点登录入口→勾协议→一键登录→确定。
        登录后回首页，后续导航不会再撞登录墙。

        参数：
          mine_entry    —— 底栏「我的」Tab 文本（默认「我的」）
          login_trigger —— 登录入口文本（默认自动检测「去登录/点击登录/登录」）
          confirm_words —— 登录确认弹窗按钮候选词（app 可能用「确定」或「确认」）

        返回 True=已登录（或登录成功）；False=登录失败（调用方决定是否继续）。
        """
        # 1. 到我的页
        self.ensure_anchor(anchor_text=mine_entry, timeout=30)
        self.click_text(mine_entry)
        time.sleep(2)

        # 2. 检测登录态
        root = self.dump_tree()
        texts = []
        def _w(n):
            t = (n.get("attributes") or {}).get("text") or ""
            if t.strip():
                texts.append(t)
            for c in n.get("children", []):
                _w(c)
        _w(root)
        joined = " ".join(texts)

        # 已登录？
        logged_markers = ("华为用户", "已登录", "欢迎回来")
        if any(m in joined for m in logged_markers):
            print("PRECONDITION_LOGIN: 已登录，跳过")
            self.press_back()
            time.sleep(1)
            return True

        # 未登录——找登录入口
        trigger = login_trigger
        if trigger is None:
            for t in ("去登录", "点击登录", "登录", "立即登录"):
                if t in joined:
                    trigger = t
                    break
        if trigger is None:
            print("PRECONDITION_LOGIN: 未找到登录入口（可能无需登录）")
            return True  # 无入口=可能无需登录

        print(f"PRECONDITION_LOGIN: 未登录→点「{trigger}」")
        self.click_text(trigger)
        time.sleep(3)

        # 3. mock 登录链（勾协议→一键登录→确定）
        cb = self.find_component(BY.type("Checkbox"))
        if cb:
            cb.click()
            time.sleep(1)

        self.click_if_exist(BY.text("华为账号一键登录"))
        time.sleep(8)

        for btn in confirm_words:
            if self.click_if_exist(BY.text(btn)):
                print(f"PRECONDITION_LOGIN: 点了「{btn}」")
                break
        time.sleep(5)

        # 4. 确认登录成功
        root2 = self.dump_tree()
        texts2 = []
        def _w2(n):
            t = (n.get("attributes") or {}).get("text") or ""
            if t.strip():
                texts2.append(t)
            for c in n.get("children", []):
                _w2(c)
        _w2(root2)
        joined2 = " ".join(texts2)
        logged = any(m in joined2 for m in logged_markers) and \
                 "一键登录" not in joined2
        print(f"PRECONDITION_LOGIN: {'✅ 登录成功' if logged else '❌ 登录失败'}")

        # 5. 回首页（后续导航从首页开始）
        self.press_back()
        time.sleep(1.5)
        self.ensure_anchor(anchor_text=mine_entry, timeout=20)
        self.press_back()  # 回首页 Tab
        time.sleep(1)
        return logged

    def verify_page(self, name: str, expect_keywords: list,
                    exclude_keywords: list = None,
                    require_all: bool = False,
                    dump_on_miss: bool = True) -> bool:
        """执行层页面身份核验（v2.2.78；v2.2.79 精确化）。

        参数：
          expect_keywords  —— 期望关键词列表。默认任一命中即通过（宽泛模式）；
          exclude_keywords —— 排除词列表——当前页含任一排除词即判 MISS（防止
                              上游入口页关键词误命中：如「反馈」命中了「意见反馈」
                              入口菜单项但实际还停在我的页）。
          require_all      —— True 时要求全部关键词命中（严格模式，用于关键页）。

        v2.2.79 回灌（run-20261012-035336 13 例 page_mismatch）：
        宽泛模式下「反馈」命中「意见反馈」入口文本→verify 误通过→judge 判 pm。
        修复：①生成侧用**目标页独有元素**做关键词（「问题描述」而非「反馈」）；
              ②exclude_keywords 排除上游页特征词（如「我的收藏」=还停在我的页）；
              ③登录墙检测——命中登录词表（去登录/一键登录/请先登录）自动报
                LOGIN_WALL 而非 PAGE_VERIFY MISS（调用方可走 mock 登录重试）。

        用法：
          verify_page('意见反馈页', ['问题描述','上传图片'],
                      exclude_keywords=['我的收藏','去登录'])
        """
        LOGIN_WALL_WORDS = ("去登录", "一键登录", "请先登录", "华为账号一键登录")
        root = self.dump_tree()
        texts = []
        def _w(n):
            t = (n.get("attributes") or {}).get("text") or ""
            if t.strip():
                texts.append(t)
            for c in n.get("children", []):
                _w(c)
        _w(root)
        joined = " ".join(texts)

        # v2.2.79: 登录墙检测（优先于目标页判定）
        wall_hit = [w for w in LOGIN_WALL_WORDS if w in joined]
        if wall_hit and not any(k in joined for k in (expect_keywords or [])):
            print(f"LOGIN_WALL: {name} — 当前页为登录墙 ({wall_hit[:2]})，非目标页")
            if dump_on_miss:
                import os as _os, json as _json
                miss_tree = _os.path.join(self.case_dir, "layout_trees",
                                          f"login_wall_{name}.json")
                try:
                    _os.makedirs(_os.path.dirname(miss_tree), exist_ok=True)
                    _json.dump(root, open(miss_tree, "w", encoding="utf-8"),
                                ensure_ascii=False)
                except Exception:
                    pass
            # v2.2.93：登录墙在场=该页登录治理未成功 → 记挂起（pending），用例
            # 结束（close）仍未决才落 fail（计入分母，用户裁决 2026-10-13）。
            # 不立即落盘：preconditions 检测期撞墙、随后治理成功并 verify 通过
            # 的用例会被假 fail（挂起-可撤销：后续任何 verify_page 通过即撤销）
            self._login_wall_pending = (name, list(wall_hit))
            return False

        # 排除词检查
        if exclude_keywords:
            exc_hit = [k for k in exclude_keywords if k in joined]
            if exc_hit:
                print(f"NAV_MISS: {name} — 含排除词 {exc_hit[:2]}（还停在上游页），"
                      f"实际 {texts[:4]}")
                return False

        # 期望关键词检查
        if require_all:
            hit = [k for k in (expect_keywords or []) if k in joined]
            ok = len(hit) == len(expect_keywords or [])
        else:
            hit = [k for k in (expect_keywords or []) if k in joined]
            ok = len(hit) > 0

        if ok:
            # v2.2.93：目标页已达=此前的登录墙已被治理翻越（preconditions 成功
            # 场景）→ 撤销未登录归因挂起，用例按实际判定走
            if getattr(self, "_login_wall_pending", None):
                print("LOGIN_WALL_RECOVERED: 登录墙已翻越（目标页验证通过），"
                      "撤销未登录归因挂起")
                self._login_wall_pending = None
            print(f"PAGE_VERIFY: {name} OK ({hit[:2]})")
            return True
        print(f"NAV_MISS: {name} — 期望 {expect_keywords[:3]}，实际 {texts[:5]}")
        if dump_on_miss:
            import os as _os
            miss_tree = _os.path.join(self.case_dir, "layout_trees",
                                      f"nav_miss_{name}.json")
            try:
                import json as _json
                _os.makedirs(_os.path.dirname(miss_tree), exist_ok=True)
                _json.dump(root, open(miss_tree, "w", encoding="utf-8"),
                           ensure_ascii=False)
            except Exception:
                pass
        return False

    def navigate_to(self, target: str, steps: list,
                    expect_keywords: list = None,
                    exclude_keywords: list = None,
                    login_handler=None,
                    max_retries: int = 2) -> bool:
        """登录墙感知导航（v2.2.79，run-20261012-035336 13 例 pm 回灌）。

        逐步执行导航 steps → 每步后 verify_page → 撞登录墙时自动调
        login_handler（mock 登录）→ 登录后从头重走导航链。

        steps: [(action_text, callable), ...] 每步一个操作+描述
        expect_keywords: 目标页核验词（应为目标页独有元素）
        login_handler: 登录墙回调（无参 callable，返回 True=登录成功）
        """
        for attempt in range(1, max_retries + 1):
            for desc, action in steps:
                action()
                time.sleep(2)
            if expect_keywords and self.verify_page(
                    target, expect_keywords,
                    exclude_keywords=exclude_keywords):
                return True
            # 登录墙？
            if login_handler and attempt < max_retries:
                ts = []
                def _scan(n):
                    t = (n.get("attributes") or {}).get("text") or ""
                    if t.strip():
                        ts.append(t)
                    for c in n.get("children", []):
                        _scan(c)
                _scan(self.dump_tree())
                joined = " ".join(ts)
                if any(w in joined for w in ("去登录", "一键登录", "请先登录")):
                    print(f"NAV_RETRY: {target} 第{attempt}次撞登录墙→login_handler")
                    if login_handler():
                        # v2.2.93：登录治理翻越成功 → 撤销未登录归因挂起
                        if getattr(self, "_login_wall_pending", None):
                            self._login_wall_pending = None
                            print("LOGIN_WALL_RECOVERED: login_handler 登录成功，"
                                  "撤销未登录归因挂起")
                        time.sleep(2)
                        continue  # 登录成功→重走导航链
                    # v2.2.93：治理失败且墙仍在 → 挂起未登录归因（close 收口落 fail）
                    self._login_wall_pending = (
                        target, [w for w in ("去登录", "一键登录", "请先登录")
                                 if w in joined][:2])
        # v2.2.93：重走穷尽仍未达——最后一次 verify_page 已挂起则保留；
        # 无 expect_keywords 场景在此兜底挂起（wall 词在场=治理未成功）
        if not getattr(self, "_login_wall_pending", None):
            try:
                root = self.dump_tree()
                texts2 = []
                def _scan2(n):
                    t = (n.get("attributes") or {}).get("text") or ""
                    if t.strip():
                        texts2.append(t)
                    for c in n.get("children", []):
                        _scan2(c)
                _scan2(root)
                j2 = " ".join(texts2)
                hit2 = [w for w in ("去登录", "一键登录", "请先登录") if w in j2]
                if hit2:
                    self._login_wall_pending = (target, hit2[:2])
            except Exception:
                pass
        return False

    def find_smart(self, ident: str = None, text: str = None,
                   type: str = None) -> object:
        """ID 优先分层查找（v2.2.81）：BY.id → 显式BY.text；仅未指定ID时允许BY.type。

        ident 有值先试 BY.id（稳定，不受文案/多语言影响）；miss 降 text（含
        click_text 同款语义自愈）；指定ID后禁止再降type，防误点同类组件。命中打印 LOCATOR_LAYER 留痕，
        报告可审计「哪些控件还在用 text 层」（倒逼 demo 补 .id()）。返回
        组件或 None。"""
        if ident:
            comp = self.find_component(BY.id(ident))
            if comp is not None:
                print(f"LOCATOR_LAYER: id '{ident}' 命中（L1，稳定层）")
                return comp
            print(f"LOCATOR_LAYER: id '{ident}' 未命中→降级 text 层")
        if text:
            comp = self.find_component(BY.text(text))
            if comp is not None:
                print(f"LOCATOR_LAYER: text '{text}' 命中（L2{'，id 缺失' if ident else ''}）")
                return comp
            root = self.dump_tree()
            if root is not None:
                actual = semantic_text_node(root, text)
                if actual and actual != text:
                    comp = self.find_component(BY.text(actual))
                    if comp is not None:
                        print(f"LOCATOR_LAYER: text '{text}'→'{actual}'（L2 语义自愈）")
                        return comp
        # 指定ID后，类型相同不代表目标相同；允许显式text恢复，禁止盲点同类组件。
        if ident:
            return None
        if type:
            comp = self.find_component(BY.type(type))
            if comp is not None:
                print(f"LOCATOR_LAYER: type '{type}' 命中（L3 兜底层）")
                return comp
        return None

    def click_smart(self, ident: str = None, text: str = None, type: str = None,
                    wait_after: float = 2.0) -> bool:
        """ID 优先分层点击（v2.2.81）：find_smart 定位 → 组件级点击。

        生成脚本的标准点击入口：查 id-map 有 id 传 ident；无 id 传 text。
        demo 补 .id() 后脚本零改动自动升级到 L1。返回 False=三层均未命中。"""
        comp = self.find_smart(ident=ident, text=text, type=type)
        if comp is None:
            return False
        comp.click()
        time.sleep(wait_after)
        return True

    def click_text(self, text: str, wait_sec: float = 2.0, retries: int = 2,
                   wait_after: float = 2.0) -> bool:
        """语义自愈文本点击（v2.2.76，WSD route-map 文案臆造回灌）：
        L1 BY.text 精确 → L2 树内语义匹配（semantic_text_node：子串/关键词）→
        以实际文案组件级点击（comp.click()，禁坐标换算）。route 说「问题反馈」、
        树上是「意见与反馈」时 L2 自愈，零返工。自愈命中打印 TEXT_FALLBACK_HIT
        留痕（报告可审计漂移）。返回 False=两级均未命中（调用方 assert 失败语义）。"""
        if self.click_if_exist(BY.text(text), wait_sec=wait_sec, retries=1):
            return True
        try:
            root = self.dump_tree()
        except Exception:
            root = None
        if root is not None:
            actual = semantic_text_node(root, text)
            if actual and actual != text:
                print(f"TEXT_FALLBACK_HIT: '{text}' → '{actual}'（树内语义匹配，v2.2.76 自愈）")
                if self.click_if_exist(BY.text(actual), wait_sec=1, retries=1):
                    self.driver.wait(int(wait_after)) if wait_after >= 1 else None
                    return True
        return False

    def recover_app(self) -> bool:
        """应用崩溃恢复处方（v2.2.76，WSD 聚合登录崩溃 43min 现场考古回灌）：
        aa start → 前台校验 → 仍失败 bm clean -d 复位一次 → 再拉起 → 校验。
        返回 True=恢复；False=不可达（调用方按 app_crash blocked 处置并继续其余
        用例，勿再重试）。清数据会重置登录态/缓存——崩溃后的坏状态本就不可用。"""
        import subprocess as _sp
        import time as _t
        if self.start_app() and self.app_foreground() is not False:
            return True
        _sp.run(["hdc", "-t", self.device_sn, "shell",
                 f"bm clean -n {self.app_package} -d"],
                capture_output=True, timeout=30)
        _t.sleep(1.5)
        ok = self.start_app()
        fg = self.app_foreground()
        return bool(ok and fg is not False)

    def ensure_anchor(self, anchor_key: str = None, anchor_text: str = None,
                      timeout: float = 40.0, extra_dismiss: dict = None) -> bool:
        """锚点驱动的启动收敛（v2.2.74，run-20261010-110449 回灌）。

        动机：开屏广告偶发填充的 demo 上，start_app() 返回 True（前台包名已是
        被测 app——广告页/弹窗就渲染在 app 窗口内）但目标页锚点不在树上；裸
        sleep 等不稳、单轮 clear_popups 管不住链式弹窗（广告→权限→隐私），
        探针与用例脚本各自手搓「循环清弹窗等锚点」重复且易漏。

        行为：循环【锚点判定（BY.key 或 BY.text 任一命中即达）→ extra_dismiss
        钩子（app 特有弹窗治理，如未保存确认弹窗 {text:'确认返回', confirm:'确定'}，
        命中 text 点 confirm）→ clear_popups()（广告/权限/登录弹窗通用治理）→
        前台重拉（press_back + start_app 幂等）】直至锚点出现或超时。
        与 start_app 的 home_anchor_key 参数互补：那个只等 key 出现不治理弹窗。

        返回 True=锚点达成；False=超时（调用方 assert 决定失败语义——
        导航类失败应抛 NavigationLost 而非静默续跑）。
        仅新增公开方法，不改 start_app/clear_popups 既有行为。"""
        import time as _time
        deadline = _time.time() + timeout
        rounds = 0
        while _time.time() < deadline:
            if anchor_key and self.driver.find_component(BY.key(anchor_key)) is not None:
                return True
            if anchor_text and self.driver.find_component(BY.text(anchor_text)) is not None:
                return True
            if extra_dismiss:
                t, c = extra_dismiss.get("text"), extra_dismiss.get("confirm")
                if t and self.driver.find_component(BY.text(t)) is not None:
                    btn = self.driver.find_component(BY.text(c)) if c else None
                    if btn is not None:
                        btn.click()
                        _time.sleep(1.5)
            try:
                self.clear_popups()
            except Exception as e:  # noqa: BLE001 治理是清障不是断言
                print("ENSURE_ANCHOR_CLEAR_ERR: %s" % e)
            rounds += 1
            if rounds % 3 == 0:
                self.driver.press_key(2)
                _time.sleep(1)
                self.start_app()
            _time.sleep(2)
        return False


    # --------------------------------------------------------------- 捕获归档
    def _capture_diagnostic(self, name, purpose="", form=""):
        """Failure evidence is separate from planned UX captures."""
        root = os.path.join(self.case_dir, "diagnostics")
        os.makedirs(root, exist_ok=True)
        self.driver.capture_screen(os.path.join(root, name + ".jpeg"), in_pc=True)
        self.driver.UiTree.dump_to_file(os.path.join(root, name + ".json"))

    def capture(self, name: str, purpose: str = "", form: str = "", scope=None, *, capture_id: str) -> dict:
        """成对捕获截图 + 布局树并归档，返回捕获记录（追加写入 captures.json）。

        name: 捕获点短名（用于文件名，建议 01_initial / 02_keyboard_shown 风格）
        purpose: 该捕获点的用途（供 LLM 判定与人工审计理解语境）
        capture_id: case.json.capturePoints 中预先声明的唯一 ID；不从 name 推导。
        form: 形态标签（phone-portrait / tablet-landscape / fold-inner 等，多形态比对用）
        """
        with open(os.path.join(self.case_dir, "case.json"), encoding="utf-8") as stream:
            plan = json.load(stream)
        if plan.get("evidence_schema") != "ux-judge.evidence/v1":
            raise ValueError("Capture requires explicit ux-judge.evidence/v1 plan")
        points = plan.get("capturePoints")
        if not isinstance(points, list) or not all(isinstance(p, dict) and isinstance(p.get("id"), str) and p["id"].strip() and isinstance(p.get("description"), str) and p["description"].strip() for p in points):
            raise ValueError("capturePoints requires IDs and descriptions")
        ids = [p["id"] for p in points]
        if len(set(ids)) != len(ids):
            raise ValueError("Duplicate planned capture_id")
        if not isinstance(capture_id, str) or capture_id not in ids:
            raise ValueError("Undeclared capture_id: " + str(capture_id))
        if any(c.get("capture_id") == capture_id for c in self.captures):
            raise ValueError("Duplicate capture_id: " + capture_id)
        safe = re.sub(r"[^0-9A-Za-z_.-]+", "_", name)
        shot = os.path.join(self.shot_dir, f"{safe}.jpeg")
        tree = os.path.join(self.tree_dir, f"{safe}.json")
        if any(os.path.normcase(os.path.join(self.case_dir, c["screenshot"])) == os.path.normcase(shot) for c in self.captures):
            raise ValueError("Capture filename would overwrite existing evidence: " + name)
        # B5（v2.2.23）捕获点前台校验：目标应用死了/被占 → 幂等重拉自愈一次；
        # 仍非目标 → foreground_package 如实记录，判定侧 A9 断言 blocked（不发 LLM）
        fg_pkg, re_pulled = (self._ensure_app_alive() if self.auto_ensure_app_alive
                             else (None, False))
        self._seq += 1
        capture_pair(self.driver, shot, tree)
        if scope:
            with open(tree, encoding="utf-8") as f:
                scoped = require_visible_node(json.load(f), scope)
            purpose += "；目标容器限定：" + json.dumps({"locator": scope, "bounds": (scoped.get("attributes") or {}).get("bounds")}, ensure_ascii=False) + "；仅检测此容器，底层页面文本不能作为该弹层身份依据"
        # v2.2.28：device_state 单次采集复用（旧实现一捕获点调两次，含 hidumper
        # fold_state 查询后成本翻倍）
        ds = self.device_state()
        record = {
            "seq": self._seq,
            "name": name,
            "capture_id": capture_id,
            "purpose": purpose,
            "form": form or ds["orientation"],
            "device_state": ds,
            # A9 判定侧前台包名证据（v2.2.23）：None=探测不可用（含历史数据，软放行）
            "foreground_package": fg_pkg,
            "app_re_pulled": re_pulled,
            "screenshot": os.path.relpath(shot, self.case_dir),
            "layout_tree": os.path.relpath(tree, self.case_dir),
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
        }
        self.captures.append(record)
        with open(self.captures_file, "w", encoding="utf-8") as f:
            json.dump(self.captures, f, ensure_ascii=False, indent=2)
        return record

    # ------------------------------------------------------------- 滑动公式
    # 安全区域约束（防误触系统栏，verification-rules.md「滑动安全区域约束」节）
    # 垂直滑动：起点 y 必须在 [屏高×10%, 屏高×90%] 区间（避开顶部状态栏和底部导航栏）
    # 水平滑动：起点 x 必须在 [屏宽×10%, 屏宽×90%] 区间（避开屏幕左右边缘）


    # ----------------------------------------------------------- 滚动+停滞


    # ------------------------------------------------------------- 场景动作


    # ------------------------------------------------------------- 软件开合


    def _rotation_lock_lookup(self, rotation: str):
        """记忆命中 → 条目 dict；禁用/无 run 根/未命中 → None（懒加载一次）。"""
        if not rotation_memory_enabled() or not self._rot_memo_path:
            return None
        if self._rot_memo is None:
            try:
                with open(self._rot_memo_path, encoding="utf-8") as f:
                    self._rot_memo = json.load(f)
            except Exception:
                self._rot_memo = {"entries": []}
        if self._page_key_cache is None:
            self._page_key_cache = rotation_page_key(self.case_dir)
        return rotation_lock_match(self._rot_memo.get("entries"),
                                   self.device_sn, self.app_package,
                                   rotation, self._page_key_cache)

    def _rotation_lock_record(self, rotation: str, detail: str) -> None:
        """首次实测 rotation_locked_by_app → 落 run 级记忆（read-modify-write 合并，
        多设备并行用例进程的良性竞态：极端并发丢一条=下一用例重新实测，语义无损；
        写失败静默——记忆是优化项不是正确性依赖，分型结论已在本用例 result 落盘）。"""
        if not rotation_memory_enabled() or not self._rot_memo_path:
            return
        if self._rot_memo is None:
            self._rotation_lock_lookup(rotation)  # 确保已加载
        if self._page_key_cache is None:
            self._page_key_cache = rotation_page_key(self.case_dir)
        entry = {
            "device_sn": self.device_sn,
            "bundle": self.app_package,
            "rotation": rotation,
            "page_key": self._page_key_cache,
            "case": os.path.basename(self.case_dir),
            "at": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "evidence": str(detail)[:200],
        }
        entries = self._rot_memo.setdefault("entries", [])
        if not rotation_lock_match(entries, self.device_sn, self.app_package,
                                   rotation, self._page_key_cache):
            entries.append(entry)
            try:
                tmp = self._rot_memo_path + ".tmp"
                with open(tmp, "w", encoding="utf-8") as f:
                    json.dump(self._rot_memo, f, ensure_ascii=False, indent=1)
                os.replace(tmp, self._rot_memo_path)
                print(f"ROTATION_LOCK_MEMO: 记录 app 方向锁（{self.app_package} × "
                      f"{rotation} × page={self._page_key_cache or '∅'}）——同键后续"
                      f"用例记忆回放（HYPIUM_ROTATION_MEMORY=0 可关）")
            except Exception as e:
                print(f"ROTATION_MEMO_WRITE_FAIL: {e}（记忆为优化项，不影响本次分型）")

    def require_form(self, rotation: str = None, fold: str = None):
        """B4 形态硬要求（v2.2.23；v2.2.28 增软件开合参数）：任一要求未达成
        直接抛 FormUnreachable。

        rotation: 'ROTATION_0'/'ROTATION_90'/'ROTATION_180'/'ROTATION_270'（朝向
        语义，见 try_rotate）；fold: 'folded'/'expanded'/'half'/'full'（见
        set_fold_state；full=三折 G 全面板显示形态，v2.2.37）+ 本机 extra_forms
        目标（Mate XT2 'n'/'v'/'m_left'，v2.2.38——set_fold_state 按「语义 ∪
        本机 extra」受理）。
        组合传参时**先开合后旋转**——开合换屏后朝向语义才对齐新活动屏。
        生成脚本标准用法（模板第 4 条约定）：禁止「WARN 后继续」——run-213100/
        220220 实证错形态执行产出假判定（竖屏截图判横屏检测 + 18s/例空探测）。"""
        if fold is not None and not self.set_fold_state(fold):
            raise FormUnreachable(
                f"折叠形态未达成（{fold}：开合命令未生效或 DMS/RS 开合态未确认，"
                f"v2.2.36 词表口径；full 另含 full_form 未配置/基底铺垫失败/"
                f"-g 后全面板未确认，v2.2.37）")
        if rotation is not None:
            # v2.2.54 旋转锁记忆回放：同（设备+包+朝向+页面）已实测锁定 → 直接
            # 分型 FormUnreachable（同 kind 落盘，报告口径与首测一致）
            memo = self._rotation_lock_lookup(rotation)
            if memo:
                print(f"ROTATION_LOCK_MEMO_HIT: 记忆回放（{memo.get('at')} 用例 "
                      f"{memo.get('case')} 已实测本 app 本页锁定向）——跳过重复 "
                      f"try_rotate；HYPIUM_ROTATION_MEMORY=0 可关")
                raise FormUnreachable(
                    f"目标形态未达成（{rotation}，分型=rotation_locked_by_app——"
                    f"run 级旋转锁记忆回放：{memo.get('at')} 用例 {memo.get('case')} "
                    f"已实测（{memo.get('evidence')}），同键用例不再重复实测；"
                    f"HYPIUM_ROTATION_MEMORY=0 可关）",
                    kind="rotation_locked_by_app")
            if not self.try_rotate(rotation):
                kind, detail = getattr(self, "_rotation_failure", None) or (
                    "form_unreachable", "策略拒绝/通道未达成（细节见执行日志）")
                if kind == "rotation_locked_by_app":
                    self._rotation_lock_record(rotation, detail)  # 只记有回证的锁
                raise FormUnreachable(
                    f"目标形态未达成（{rotation}，分型={kind}）：{detail}", kind=kind)

    def _rotation_allowed(self, rotation):
        dtype = self._device_class()
        if dtype == 'phone':
            print(f'ROTATION_POLICY_DENY: phone 不支持旋转（目标 {rotation}，当前朝向不符）')
            self._rotation_failure = ('form_unreachable', 'phone 策略拒绝旋转')
            return False
        if dtype == 'foldable':
            state, _ = self.fold_state()
            extra_targets = load_extra_forms_config(self.device_sn)
            if state not in ('expanded', 'full') and state not in extra_targets:
                print(f"ROTATION_POLICY_DENY: 折叠屏 {state or '未知'} 态不支持旋转（仅内屏展开态支持；v2.2.37 起含 full，v2.2.38 起含本机 extra_forms）")
                self._rotation_failure = ('form_unreachable', f"折叠屏 {state or '未知'} 态策略拒绝旋转")
                return False
        return True

    def _device_class(self) -> str:
        """设备类型（v2.2.30 旋转策略）：'phone'/'tablet'/'foldable'/'unknown'。

        device_gate 探测+分类（param get 三参数 + 姿态 3301 + RenderService screen，
        与阶段3调度闸门同一条分类链），本 runner 缓存一次、仅 try_rotate 真需要
        旋转时才探测（早退路径零成本）。探测失败/模块异常 → 'unknown'（旋转侧
        保守放行=现状行为——策略探测自身故障不升级为执行中断）。
        """
        if self._device_class_cache is None:
            try:
                from device_gate import probe_device
                rec = probe_device(self.device_sn)
                self._device_class_cache = (rec or {}).get("class") or "unknown"
            except Exception:
                self._device_class_cache = "unknown"
        return self._device_class_cache


    # ------------------------------------------------- v2.2.47 FormExecutor
    # 三态判定模型（用户设计 2026-09-29）：发命令 → 看 DMS 回执 → 看 app 层跟随。
    # 回执=发送前后 DMS 事件日志新增行（设备时钟偏移无关——XT 实测设备钟≈
    # PC-0.8s，相对差不受影响）；app 层跟随=driver.get_display_size 宽高比。
    # 判据分型见 FORM_BLOCK_KINDS 头注（第一原则：先定责任再定口径）。
