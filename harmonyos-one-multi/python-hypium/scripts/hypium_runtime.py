"""Public device operations shared by Python Hypium workflows.

This is our wrapper, not an API supplied by the Hypium framework.
No case schema, UX rules, login policy, or model calls belong here.
"""
import json
import os
import re
from pathlib import Path
from hypium import BY, KeyCode

API_VERSION = 2
_BOUNDS_RE = re.compile(r"\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]")

def parse_bounds(b):
    """uitree bounds 字符串 "[l,t][r,b]" → (l, t, r, b) int 四元组；不可解析 → None。"""
    if not b:
        return None
    m = _BOUNDS_RE.search(str(b))
    return tuple(int(x) for x in m.groups()) if m else None

def attr_true(v) -> bool:
    """uitree 布尔属性容错（'true'/True/'false'/False 混布）→ bool。"""
    return str(v).strip().lower() == "true"

def iter_tree_nodes(root):
    """先序 yield (node, parent)；parent=None 为根。非 dict 节点跳过。"""
    stack = [(root, None)]
    while stack:
        node, parent = stack.pop()
        if not isinstance(node, dict):
            continue
        yield node, parent
        for child in reversed(node.get("children") or []):
            stack.append((child, node))

def require_visible_node(root, locator, scope=None):
    """纯树校验：隐藏祖先/零面积/视口外节点不计数；不猜被遮挡节点可点击。"""
    if not isinstance(locator, dict) or bool(locator.get("key")) == bool(locator.get("text")):
        raise ValueError("定位必须为唯一key或text")
    viewport = parse_bounds((root.get("attributes") or {}).get("bounds"))
    if not viewport:
        raise RuntimeError("布局树缺少视口bounds，不能确认可见性")

    def matches(base, target):
        field = "key" if target.get("key") else "text"
        found = []
        stack = [(base, True)]
        while stack:
            node, ancestors_visible = stack.pop()
            attrs = node.get("attributes") or {}
            visible = ancestors_visible and attrs.get("visible", True) not in (False, "false", 0)
            bounds = parse_bounds(attrs.get("bounds"))
            if visible and bounds:
                l,t,r,b = bounds
                visible = r > l and b > t and min(r,viewport[2]) > max(l,viewport[0]) and min(b,viewport[3]) > max(t,viewport[1])
            if visible and bounds and attrs.get(field) == target[field]:
                found.append(node)
            for child in node.get("children") or []:
                if isinstance(child, dict):
                    stack.append((child, visible))
        if len(found) != 1:
            raise RuntimeError(f"VISIBLE_ANCHOR_FAILED: {target} 匹配{len(found)}个可见节点，要求唯一")
        return found[0]
    base = matches(root, scope) if scope else root
    return matches(base, locator)


def capture_pair(driver, screenshot, layout_tree):
    """Save one screenshot/tree pair. Never overwrite existing evidence.

    Captures are sequential observations, not an atomic device snapshot.
    A failed pair is removed; callers decide how to register successful evidence.
    """
    shot, tree = Path(screenshot), Path(layout_tree)
    if shot.resolve() == tree.resolve():
        raise ValueError("Screenshot and layout paths must differ")
    if shot.exists() or tree.exists():
        raise FileExistsError("Evidence output already exists")
    shot.parent.mkdir(parents=True, exist_ok=True)
    tree.parent.mkdir(parents=True, exist_ok=True)
    try:
        driver.capture_screen(str(shot), in_pc=True)
        driver.UiTree.dump_to_file(str(tree))
        if not shot.is_file() or shot.stat().st_size == 0:
            raise RuntimeError("Screenshot was not written")
        with tree.open(encoding="utf-8") as stream:
            root = json.load(stream)
        if not isinstance(root, dict):
            raise ValueError("Layout tree root must be an object")
    except BaseException:
        shot.unlink(missing_ok=True)
        tree.unlink(missing_ok=True)
        raise
    return {"screenshot": str(shot), "layout_tree": str(tree)}


import importlib.util
_advanced_spec = importlib.util.spec_from_file_location("_python_hypium_advanced", Path(__file__).with_name("hypium_advanced.py"))
_advanced = importlib.util.module_from_spec(_advanced_spec)
_advanced_spec.loader.exec_module(_advanced)
_advanced.parse_bounds = parse_bounds
_advanced.attr_true = attr_true
_advanced.iter_tree_nodes = iter_tree_nodes
_advanced.require_visible_node = require_visible_node
FOLD_ARGS_DEFAULT = _advanced.FOLD_ARGS_DEFAULT
FOLD_SERVICE_DEFAULT = _advanced.FOLD_SERVICE_DEFAULT
FOLD_STATE_POLL = _advanced.FOLD_STATE_POLL
FOLD_STATE_TIMEOUT = _advanced.FOLD_STATE_TIMEOUT
FOLD_TARGETS = _advanced.FOLD_TARGETS
NavigationLost = _advanced.NavigationLost
RE_DMS_BOUNDS = _advanced.RE_DMS_BOUNDS
RE_DMS_DISPLAY_ORIENTATION = _advanced.RE_DMS_DISPLAY_ORIENTATION
RE_DMS_EVENT = _advanced.RE_DMS_EVENT
RE_DMS_FOLD_LOCK = _advanced.RE_DMS_FOLD_LOCK
RE_DMS_PHYSICAL_FOLD = _advanced.RE_DMS_PHYSICAL_FOLD
ROTATION_ASSIST_POLL = _advanced.ROTATION_ASSIST_POLL
ROTATION_ASSIST_TIMEOUT_DEFAULT = _advanced.ROTATION_ASSIST_TIMEOUT_DEFAULT
ROTATION_CHANNELS = _advanced.ROTATION_CHANNELS
ROTATION_MAX_SENDS = _advanced.ROTATION_MAX_SENDS
ROTATION_MOTION_SETTLE = _advanced.ROTATION_MOTION_SETTLE
SWIPE_START_Y_CAP = _advanced.SWIPE_START_Y_CAP
_DENSITY_CACHE = _advanced._DENSITY_CACHE
_FOLD_DMS_VOCAB = _advanced._FOLD_DMS_VOCAB
_LIVE_BAND_MIN_PX = _advanced._LIVE_BAND_MIN_PX
_LIVE_BAND_MIN_RATIO = _advanced._LIVE_BAND_MIN_RATIO
_LIVE_OCCLUDER_H_RATIO = _advanced._LIVE_OCCLUDER_H_RATIO
_LIVE_OCCLUDER_MIN_PX = _advanced._LIVE_OCCLUDER_MIN_PX
_LIVE_OCCLUDER_W_RATIO = _advanced._LIVE_OCCLUDER_W_RATIO
_RE_DENSITY = _advanced._RE_DENSITY
_RE_RENDER_RES = _advanced._RE_RENDER_RES
_RE_SCREEN_LINE = _advanced._RE_SCREEN_LINE
_is_full_panel = _advanced._is_full_panel
_live_swipe_start = _advanced._live_swipe_start
_orientation_is_portrait = _advanced._orientation_is_portrait
_parse_bounds = _advanced._parse_bounds
classify_fold_dms = _advanced.classify_fold_dms
classify_fold_state = _advanced.classify_fold_state
density_for = _advanced.density_for
dms_dump = _advanced.dms_dump
find_text_node = _advanced.find_text_node
hdc_shell = _advanced.hdc_shell
load_confirm_aliases = _advanced.load_confirm_aliases
load_extra_forms_config = _advanced.load_extra_forms_config
load_fold_cmd_config = _advanced.load_fold_cmd_config
load_full_form_config = _advanced.load_full_form_config
load_rotation_table = _advanced.load_rotation_table
parse_dms_events = _advanced.parse_dms_events
parse_dms_state = _advanced.parse_dms_state
parse_fold_screens = _advanced.parse_fold_screens
query_device_form = _advanced.query_device_form
query_fold_state = _advanced.query_fold_state
read_density = _advanced.read_density
send_posture = _advanced.send_posture
sibling_click_target = _advanced.sibling_click_target


_screen_spec = importlib.util.spec_from_file_location("_python_hypium_screen", Path(__file__).with_name("screen_control.py"))
_screen = importlib.util.module_from_spec(_screen_spec)
_screen_spec.loader.exec_module(_screen)


class HypiumOperations(_advanced.AdvancedOperations):
    """Reusable operations on a caller-owned driver and output directory.

    The caller selects a device and owns connection lifetime and app state.
    Adapters may supply driver/case_dir themselves instead of calling __init__.
    """
    def __init__(self, driver, output_dir, *, device_sn=None, app_package=None,
                 app_ability=None, device_registry_path=None, device_kind="unknown"):
        self.driver = driver
        self.case_dir = os.fspath(output_dir)
        os.makedirs(self.case_dir, exist_ok=True)
        self.device_sn = device_sn
        self.app_package = app_package
        self.app_ability = app_ability
        self.device_registry_path = device_registry_path
        self.device_kind = device_kind
        self.tree_dir = os.path.join(self.case_dir, "layout_trees")
        os.makedirs(self.tree_dir, exist_ok=True)
        self.swipe_signals_file = os.path.join(self.case_dir, "swipe_signals.log")
        self._fold_switched = False

    def click(self, selector):
        self.driver.click(selector)

    def find_component(self, selector):
        """find 代理（eval-v2 实测补充）：生成脚本的天然需求——锚点探测/输入框发现等
        只查不点的场景。直接透传 hypium driver.find_component（找不到返回 None/抛错由
        调用方处理，与 driver 语义一致）。"""
        return self.driver.find_component(selector)

    def set_screen_always_on(self):
        """环境准备调用一次，关闭自动熄屏并读回验证；不改变登录、页面或锁屏。"""
        return _screen.set_screen_always_on(self.device_sn)

    def ensure_screen_awake(self):
        """检查屏幕，只有灭屏才唤醒；锁屏/未知状态报错，不盲目解锁。"""
        return _screen.ensure_screen_awake(self.device_sn)

    def wake_and_unlock(self):
        """熄屏自动唤醒；无凭据的滑动锁注入一次经验证的上滑手势解锁并逐次复核；
        凭据锁（设备设密码）自动划不开，抛 SCREEN_LOCKED 由调用方提示用户。"""
        return _screen.wake_and_unlock(self.device_sn)

    def wake_device(self):
        """兼容旧入口，改为按需唤醒和明确报错，不再吞掉设备错误。"""
        return self.ensure_screen_awake()

    def click_if_exist(self, selector, wait_sec: float = 2.0, retries: int = 3) -> bool:
        """查找并点击控件；wait_sec>0 时先等待页面稳定（hypium find_component 无超时参数）。

        find 未命中时轮询重试（默认 3 次×2s）：冷启动后 Tab/NavDestination 首次挂载
        是懒渲染，一次性 find 在渲染完成前执行会误报「未找到」（实测批量执行中
        「我的」页菜单首切渲染 >2s，热态 3s 内稳定命中）。
        返回 False 表示未找到（调用方 assert 时给出行号可定位的失败信息）。
        """
        try:
            if wait_sec > 0:
                self.driver.wait(int(wait_sec))
            comp = self.driver.find_component(selector)
            tries = 0
            while comp is None and tries < retries:
                self.driver.wait(2)
                tries += 1
                comp = self.driver.find_component(selector)
            if comp is not None:
                comp.click()
                return True
        except Exception:
            pass
        return False

    def dump_tree(self):
        """读取当前布局树；临时查询文件不登记为业务证据。"""
        tf = os.path.join(self.case_dir, "_nav_tree.json")
        self.driver.UiTree.dump_to_file(tf)
        with open(tf, encoding="utf-8") as f:
            return json.load(f)

    def input_text(self, selector, text: str):
        self.driver.input_text(selector, text)

    def press_back(self):
        self.driver.press_key(KeyCode.BACK)

    def go_home(self):
        self.driver.go_home()

    def wait(self, sec: float):
        self.driver.wait(sec if isinstance(sec, int) else int(sec))

    def require_visible(self, locator, scope=None):
        """从当前树中验证唯一且首屏可见的控件；可限定到唯一目标容器子树。"""
        root = self.dump_tree()
        return require_visible_node(root, locator, scope)

    def require_condition(self, name, check, scope=None):
        """动态业务前置条件：check由AI按源码生成，失败立即停止，不继续猜测。"""
        root = self.dump_tree()
        if scope:
            root = require_visible_node(root, scope)
        if check(root) is not True:
            raise RuntimeError(f"PRECONDITION_FAILED: {name}")
        print(f"PRECONDITION_OK: {name}")
        return True

    def click_in_scope(self, scope, locator):
        """先验证唯一容器内控件，再校验全局同定位无歧义，避免点击底层同名项。"""
        root = self.dump_tree()
        require_visible_node(root, locator, scope)
        require_visible_node(root, locator)
        selector = BY.key(locator["key"]) if locator.get("key") else BY.text(locator["text"])
        self.click(selector)

