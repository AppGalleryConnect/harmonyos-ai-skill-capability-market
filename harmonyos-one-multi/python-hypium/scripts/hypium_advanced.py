"""Generic app restart, scrolling, and device form operations.

Device-specific calibration is supplied by registry_path. This module never reads
workflow case files or decides UX verdicts. Public entry point: hypium_runtime.py.
"""
import json
import os
import re
import shutil
import subprocess
import time
from hypium import BY

SWIPE_START_Y_CAP = {(2584, 1828): 1645, (1828, 2584): 2326, (1264, 1848): 1663, (1320, 2856): 2570, (1080, 2376): 2138, (2560, 1600): 1440, (1600, 2560): 2304}
FOLD_SERVICE_DEFAULT = '4607'
FOLD_ARGS_DEFAULT = {'folded': '-p', 'expanded': '-y', 'half': '-z'}
FOLD_TARGETS = ('folded', 'half', 'expanded', 'full')
FOLD_STATE_TIMEOUT = 12.0
FOLD_STATE_POLL = 1.0
ROTATION_ASSIST_TIMEOUT_DEFAULT = 0.0
ROTATION_ASSIST_POLL = 2.0
ROTATION_MOTION_SETTLE = 2.0
ROTATION_MAX_SENDS = 4
_RE_SCREEN_LINE = re.compile('screen\\[\\d+\\]:\\s*id=(\\d+),\\s*powerStatus=POWER_STATUS_(\\w+)')
_RE_RENDER_RES = re.compile('render resolution=(\\d+)x(\\d+)')
_RE_DENSITY = re.compile('densityDpi\\[(\\d+)\\]|density[=_ ](\\d{3})')
_RE_DENSITY_DMS = re.compile(r"^Density:[ \t]*([0-9]+(?:\.[0-9]+)?)[ \t]*\r?$", re.M)
_DENSITY_CACHE = {}
_FOLD_DMS_VOCAB = {'FOLDED': 'folded', 'HALF_FOLD': 'half', 'EXPAND': 'expanded', 'FOLD_STATE_EXPAND_WITH_SECOND_EXPAND': 'full'}
ROTATION_CHANNELS = ('sa4607', 'uitest_rpc')
RE_DMS_DISPLAY_ORIENTATION = re.compile('DisplayOrientation:\\s*(\\d)')
RE_DMS_BOUNDS = re.compile('Bounds<L,T,W,H>:\\s*(-?\\d+),\\s*(-?\\d+),\\s*(\\d+),\\s*(\\d+)')
RE_DMS_PHYSICAL_FOLD = re.compile('PhysicalFoldStatus:\\s*([A-Z_]+)')
RE_DMS_FOLD_LOCK = re.compile('FoldLockStatus:\\s*([A-Z_]+)')
RE_DMS_EVENT = re.compile('\\[(\\d{2}-\\d{2}\\s\\d{2}:\\d{2}:\\d{2}\\.\\d{3})\\]:\\s*screenId:\\s*(\\d+)\\s+rotation:\\s*(\\d+)\\s+width:\\s*(\\d+)\\s+height:\\s*(\\d+)\\s+type:\\s*(\\w+)')
_LIVE_OCCLUDER_H_RATIO = 0.08
_LIVE_OCCLUDER_W_RATIO = 0.3
_LIVE_OCCLUDER_MIN_PX = 20
_LIVE_BAND_MIN_PX = 48
_LIVE_BAND_MIN_RATIO = 0.06

class NavigationLost(RuntimeError):
    """Navigation action did not reach its expected observable destination."""

    def __init__(self, message: str, expected: str='', actual: str=''):
        super().__init__(message)
        self.expected = expected
        self.actual = actual

def find_text_node(root, text: str):
    """全树找 attributes.text 全等首个节点 → (node, parent)；未命中 → (None, None)。"""
    for node, parent in iter_tree_nodes(root):
        if (node.get('attributes') or {}).get('text') == text:
            return (node, parent)
    return (None, None)

def sibling_click_target(node: dict, parent: dict):
    """文本节点的可点击目标选择（「Text + 右箭头 Image」入口行模式，v2.2.63）。"""
    cands = []
    p_bounds = parse_bounds((parent.get('attributes') or {}).get('bounds')) if isinstance(parent, dict) else None
    if p_bounds:
        cands.append(('父容器中心（%s）' % (parent.get('attributes') or {}).get('type', '?'), ((p_bounds[0] + p_bounds[2]) // 2, (p_bounds[1] + p_bounds[3]) // 2)))
    for child in parent.get('children') or [] if isinstance(parent, dict) else []:
        if not isinstance(child, dict) or child is node:
            continue
        a = child.get('attributes') or {}
        if str(a.get('type', '')).lower() != 'image' or not attr_true(a.get('clickable')):
            continue
        cb = parse_bounds(a.get('bounds'))
        if not cb or cb[2] <= cb[0] or cb[3] <= cb[1]:
            continue
        if cb[2] - cb[0] > 120 or cb[3] - cb[1] > 120:
            continue
        cands.insert(0, ('箭头 Image（bounds %s）' % a.get('bounds'), ((cb[0] + cb[2]) // 2, (cb[1] + cb[3]) // 2)))
    return cands[0] if cands else (None, None)

def hdc_shell(sn: str, args, timeout: float=15.0) -> str:
    """hdc -t <sn> shell <args...> → stdout（失败/超时返回 ''，不抛错）。"""
    try:
        r = subprocess.run(['hdc', '-t', sn, 'shell', *args], capture_output=True, text=True, timeout=timeout, encoding='utf-8', errors='replace')
        return r.stdout or ''
    except Exception:
        return ''

def read_density(sn: str) -> int:
    """读取逻辑 densityDpi：DMS 优先，旧 RenderService 兜底，未知返回 0。

    DMS 的 Density 是 vp/px 逻辑换算系数，乘 160 转为 densityDpi。
    DPI<X, Y> 是物理 DPI，DensityInCurResolution 也不作替代。
    所有查询仅使用显式指定的设备，不根据机型或分辨率猜测。
    """
    out = hdc_shell(sn, ['hidumper', '-s', 'DisplayManagerService', '-a', '-a'])
    m = _RE_DENSITY_DMS.search(out)
    if m:
        density = float(m.group(1)) * 160
        if 0 < density < float('inf'):
            dpi = int(round(density))
            if dpi > 0:
                return dpi
    out = hdc_shell(sn, ['hidumper', '-s', 'RenderService', '-a', 'screen'])
    m = _RE_DENSITY.search(out)
    return int(m.group(1) or m.group(2)) if m else 0


def density_for(sn: str, w, h) -> int:
    """按（sn, 屏幕物理尺寸）缓存的 density 查询（v2.2.53）。"""
    key = (sn,) + tuple(sorted((int(w), int(h))))
    if key not in _DENSITY_CACHE:
        _DENSITY_CACHE[key] = read_density(sn)
    return _DENSITY_CACHE[key]

def parse_fold_screens(rs_output: str) -> list:
    """解析 RenderService screen dump 双屏信息（纯函数，离线喂历史输出可回归）。"""
    if not rs_output or 'foldScreenIds_' not in rs_output:
        return []
    screens = []
    for line in rs_output.splitlines():
        if 'screen[' not in line:
            continue
        m = _RE_SCREEN_LINE.search(line)
        if not m:
            continue
        r = _RE_RENDER_RES.search(line)
        w, h = (int(r.group(1)), int(r.group(2))) if r else (0, 0)
        screens.append({'id': int(m.group(1)), 'power': m.group(2), 'w': w, 'h': h})
    return screens

def classify_fold_state(screens: list) -> str:
    """双屏 powerStatus → 开合态分类（纯函数）。"""
    if not screens:
        return 'unknown'
    on = [s for s in screens if s['power'] == 'ON']
    if not on:
        return 'screen_off'
    if len(on) != 1:
        return 'unknown'
    inner = max(screens, key=lambda s: s['w'] * s['h'])
    return 'expanded' if on[0]['id'] == inner['id'] else 'folded'

def classify_fold_dms(physical_fold: str):
    """DMS PhysicalFoldStatus → 开合态（纯函数，v2.2.36 三折/阔折叠扩展）。"""
    return _FOLD_DMS_VOCAB.get(physical_fold)

def _is_full_panel(bounds: tuple, panel_dims: tuple) -> bool:
    """显示层 G 判定（纯函数）：逻辑 Bounds 尺寸 == 全面板尺寸（无序对相等）。"""
    if not bounds or not panel_dims:
        return False
    bw, bh = bounds
    if not (bw and bh):
        return False
    return (min(bw, bh), max(bw, bh)) == (min(panel_dims), max(panel_dims))

def query_device_form(sn: str, *, registry_path=None) -> dict:
    """只读查询折叠和显示原始状态；DMS 优先，RS 仅作兼容回退。"""
    screens = parse_fold_screens(hdc_shell(sn, ['hidumper', '-s', 'RenderService', '-a', 'screen']))
    st = parse_dms_state(dms_dump(sn))
    dms_class = classify_fold_dms(st.get('physical_fold'))
    state = dms_class
    # 系统已明确报告三屏全展开时，不依赖本地面板尺寸标定，也不降级。
    if dms_class and dms_class != 'full':
        if dms_class == 'expanded':
            cfg = load_full_form_config(sn, registry_path=registry_path)
            if cfg and _is_full_panel(st.get('bounds'), cfg['panel_dims']):
                state = 'full'
        if state != 'full':
            for name, cfg in load_extra_forms_config(sn, registry_path=registry_path).items():
                if dms_class not in (cfg.get('exclude_dms_class') or []) and _is_full_panel(st.get('bounds'), cfg['bounds']):
                    state = name
                    break
    elif dms_class == 'full':
        # v2.2.38 收紧语义落地：物理全开（SECOND_EXPAND）+ 非全面板显示窗时窗口即形态，
        # 按本机 extra_forms bounds 报语义名（XT2 物理全开可停 M左/外屏），防幂等假直通
        # 拿错窗口；无 full_form 标定、全面板窗口或未登记窗口维持 full（不虚构）。
        full_cfg = load_full_form_config(sn, registry_path=registry_path)
        if full_cfg and not _is_full_panel(st.get('bounds'), full_cfg['panel_dims']):
            for name, cfg in load_extra_forms_config(sn, registry_path=registry_path).items():
                if dms_class not in (cfg.get('exclude_dms_class') or []) and _is_full_panel(st.get('bounds'), cfg['bounds']):
                    state = name
                    break
    elif not dms_class:
        state = classify_fold_state(screens) if screens else None
    return {'fold_state': state, 'screens': screens, 'dms': st}


def query_fold_state(sn: str, *, registry_path=None) -> tuple:
    """返回 (state, screens)；即使 RS 不可用，仍保留可用的 DMS 状态。"""
    observed = query_device_form(sn, registry_path=registry_path)
    return observed['fold_state'], observed['screens']

_MODEL_CACHE = {}


def _device_model(sn: str) -> str:
    """SN → const.product.model（v2.2.116 机型键解析）。

    进程内缓存（每 SN 一次实探）；hdc 缺席/设备不在线/超时 → ''（调用方回退
    SN 键，不猜机型）。短超时防离线测试环境拖慢。"""
    if sn in _MODEL_CACHE:
        return _MODEL_CACHE[sn]
    model = ''
    try:
        if shutil.which('hdc'):
            model = (hdc_shell(sn, ['param', 'get', 'const.product.model'],
                               timeout=5.0) or '').strip()
    except Exception:
        model = ''
    _MODEL_CACHE[sn] = model
    return model


def _per_device_entry(fc: dict, sn: str) -> dict:
    """per_device 条目解析：**机型键优先，SN 键回退**（v2.2.116 用户裁决——
    机型族配置按机型键，不绑单台 SN；换机即用、零登记）。

    SN 键回退兼容两类存量：旧 per_device SN 条目与 form_tables 式单机标定
    数据。机型解析失败（离线/无 hdc/未注册设备）→ 回退 SN 键，不猜。"""
    per = fc.get('per_device') or {}
    model = _device_model(sn)
    if model and model in per:
        return per[model] or {}
    return per.get(sn) or {}


def load_fold_cmd_config(sn: str, *, registry_path=None) -> tuple:
    """开合命令模板：device-registry.json fold_control 节按设备覆盖，缺省内置。"""
    service, args = (FOLD_SERVICE_DEFAULT, dict(FOLD_ARGS_DEFAULT))
    try:
        path = registry_path
        with open(path, encoding='utf-8') as f:
            fc = json.load(f).get('fold_control') or {}
        per = _per_device_entry(fc, sn)
        service = per.get('service_id') or fc.get('service_id') or service
        args.update(fc.get('args') or {})
        args.update(per.get('args') or {})
    except Exception:
        pass
    return (service, args)

def load_full_form_config(sn: str, *, registry_path=None):
    """三折 G 显示形态（full_form）配置：registry fold_control.full_form，"""
    try:
        path = registry_path
        with open(path, encoding='utf-8') as f:
            fc = json.load(f).get('fold_control') or {}
        per = _per_device_entry(fc, sn)
        cfg = per.get('full_form') or fc.get('full_form')
        if not cfg:
            return None
        dims = cfg.get('panel_dims')
        if not dims or len(dims) != 2:
            return None
        return {'arg': str(cfg.get('arg') or '-g'), 'panel_dims': (int(dims[0]), int(dims[1]))}
    except Exception:
        return None

def load_extra_forms_config(sn: str, *, registry_path=None) -> dict:
    """设备级扩展显示形态（v2.2.38）：registry fold_control.per_device.<sn>."""
    try:
        path = registry_path
        with open(path, encoding='utf-8') as f:
            fc = json.load(f).get('fold_control') or {}
        per = _per_device_entry(fc, sn)
        out = {}
        for name, cfg in (per.get('extra_forms') or {}).items():
            dims = cfg.get('bounds') if isinstance(cfg, dict) else None
            if not dims or len(dims) != 2:
                continue
            out[str(name)] = {'arg': str(cfg.get('arg') or ''), 'bounds': (int(dims[0]), int(dims[1])), 'exclude_dms_class': [str(x) for x in cfg.get('exclude_dms_class') or []]}
        return out
    except Exception:
        return {}


def load_confirm_aliases(sn: str, *, registry_path=None) -> dict:
    """确认别名（v2.2.40）：registry fold_control.per_device.<sn>.confirm_"""
    try:
        path = registry_path
        with open(path, encoding='utf-8') as f:
            fc = json.load(f).get('fold_control') or {}
        per = _per_device_entry(fc, sn)
        out = {}
        for target, aliases in (per.get('confirm_aliases') or {}).items():
            if isinstance(aliases, (list, tuple)) and aliases:
                out[str(target)] = [str(x) for x in aliases]
        return out
    except Exception:
        return {}

def load_rotation_table(sn: str, *, registry_path=None) -> dict:
    """v2.2.47 per-device 旋转通道表：device-registry.json form_tables.<sn>."""
    try:
        path = registry_path
        with open(path, encoding='utf-8') as f:
            tables = json.load(f).get('form_tables') or {}
        entry = tables.get(sn)
        if not isinstance(entry, dict):
            return {}
        out = {}
        for fold_key, orients in entry.items():
            if fold_key in ('note', 'calibrated') or not isinstance(orients, dict):
                continue
            forms = {}
            for orient, cfg in orients.items():
                if orient not in ('portrait', 'landscape') or not isinstance(cfg, dict):
                    continue
                steps = [s for s in cfg.get('steps') or [] if isinstance(s, dict) and s.get('ch') in ROTATION_CHANNELS]
                forms[orient] = {'steps': steps, 'verdict': cfg.get('verdict') or ''}
            if forms:
                out[str(fold_key)] = forms
        return out
    except Exception:
        return {}

def dms_dump(sn: str, timeout: float=10.0) -> str:
    """DMS 显示姿态 dump 原文（失败/超时回 ''，不抛错）。"""
    return hdc_shell(sn, ['hidumper', '-s', 'DisplayManagerService', '-a', '-a'], timeout=timeout)

def parse_dms_state(text: str) -> dict:
    """解析当前 DMS 状态；原始状态和折痕区域不推导、不填造默认值。"""
    text = text or ''
    mo = RE_DMS_DISPLAY_ORIENTATION.search(text)
    mb = RE_DMS_BOUNDS.search(text)
    mf = RE_DMS_PHYSICAL_FOLD.search(text)
    ml = RE_DMS_FOLD_LOCK.search(text)
    display_fold = re.search(r'^DisplayFoldStatus:[ \t]*([A-Z_]+)', text, re.M)
    def crease_rects(label):
        match = re.search(r'^' + re.escape(label) + r':[ \t]*(\[[^\r\n]*)(?:\r?\n[ \t]+\[[^\r\n]*)*', text, re.M)
        if not match:
            return None
        return [tuple(map(int, row)) for row in re.findall(r'\[(-?\d+),\s*(-?\d+),\s*(\d+),\s*(\d+)\]', match.group(0))]
    return {'orientation': int(mo.group(1)) if mo else None,
            'bounds': (int(mb.group(3)), int(mb.group(4))) if mb else None,
            'physical_fold': mf.group(1) if mf else None,
            'display_fold': display_fold.group(1) if display_fold else None,
            'fold_lock': ml.group(1) if ml else None,
            'current_crease_rects': crease_rects('CurrentCreaseRects<X, Y, W, H>'),
            'live_crease_rects': crease_rects('LiveCreaseRects<X, Y, W, H>')}

def parse_dms_events(text: str) -> list:
    """DMS dump 旋转事件日志 → 事件列表（v2.2.47 回执通道，纯函数离线可测）。"""
    events = []
    for m in RE_DMS_EVENT.finditer(text or ''):
        ts, sid, rot, w, h, etype = m.groups()
        w, h = (int(w), int(h))
        events.append({'ts': ts, 'screen_id': int(sid), 'rotation': int(rot), 'width': w, 'height': h, 'type': etype, 'portrait': w < h})
    return events

def send_posture(sn: str, n: int, service_id: str=FOLD_SERVICE_DEFAULT) -> str:
    """4607 -motion,<n> 机身姿态注入（0-3；显示朝向错位由调用方标定）。"""
    return hdc_shell(sn, ['hidumper', '-s', service_id, '-a', f'-motion,{n}'])

def _orientation_is_portrait(orientation: int) -> bool:
    """DisplayOrientation 语义（三折叠 live 实证）：0/2=竖（W<H）、1/3=横（W>H）。"""
    return orientation % 2 == 0

def _parse_bounds(s: str) -> dict:
    m = re.findall('-?\\d+', s or '')
    if len(m) >= 4:
        x1, y1, x2, y2 = map(int, m[:4])
        return {'x1': x1, 'y1': y1, 'x2': x2, 'y2': y2}
    return None

def _live_swipe_start(root, s_bounds, direction, screen_w, screen_h, cap_y, min_y):
    """活区起点计算（纯函数，离线可测）。与 find_scroll_bounds 同判据重选容器，"""
    if not isinstance(root, dict) or not s_bounds:
        return (None, None)
    sx1, sy1, sx2, sy2 = (s_bounds['x1'], s_bounds['y1'], s_bounds['x2'], s_bounds['y2'])
    sw, sh = (sx2 - sx1, sy2 - sy1)
    if sw <= 0 or sh <= 0 or screen_w <= 0 or (screen_h <= 0):
        return (None, None)
    best = None

    def _pick(node, ancestors):
        nonlocal best
        attrs = node.get('attributes') or {}
        b = _parse_bounds(attrs.get('bounds', ''))
        if b:
            t = str(attrs.get('type') or '').lower()
            scrollable = attrs.get('scrollable') in (True, 'true', 'True', 1)
            if scrollable or 'scroll' in t or 'list' in t or ('grid' in t):
                bw, bh = (b['x2'] - b['x1'], b['y2'] - b['y1'])
                if bw > 0.8 * screen_w and bh > 0.3 * screen_h:
                    if best is None or bh > best[2]['y2'] - best[2]['y1']:
                        best = (node, list(ancestors), b)
        for child in node.get('children') or []:
            _pick(child, ancestors + [node])
    _pick(root, [])
    if best is None:
        return (None, None)
    s_node, s_anc, s_b = best
    if (s_b['x1'], s_b['y1'], s_b['x2'], s_b['y2']) != (sx1, sy1, sx2, sy2):
        return (None, None)
    family = {id(s_node)}
    for a in s_anc:
        family.add(id(a))

    def _add_subtree(node):
        for child in node.get('children') or []:
            family.add(id(child))
            _add_subtree(child)
    _add_subtree(s_node)
    up = direction != 'down'
    legacy = sy1 + sh * (0.85 if up else 0.15)
    legacy = int(min(legacy, cap_y) if up else max(legacy, min_y))
    cx = (sx1 + sx2) // 2
    occluders, point_hit = ([], False)

    def _scan(node):
        nonlocal point_hit
        attrs = node.get('attributes') or {}
        b = _parse_bounds(attrs.get('bounds', ''))
        if b and id(node) not in family:
            ox1, oy1, ox2, oy2 = (b['x1'], b['y1'], b['x2'], b['y2'])
            ow, oh = (ox2 - ox1, oy2 - oy1)
            band = oh >= _LIVE_OCCLUDER_H_RATIO * screen_h and ow >= _LIVE_OCCLUDER_W_RATIO * sw
            point = ow >= _LIVE_OCCLUDER_MIN_PX and oh >= _LIVE_OCCLUDER_MIN_PX and (ox1 <= cx <= ox2) and (oy1 <= legacy <= oy2)
            if (ox1 < sx2 and ox2 > sx1 and (oy1 < sy2) and (oy2 > sy1)) and (band or point):
                occluders.append((attrs, b))
                if point:
                    point_hit = True
        for child in node.get('children') or []:
            _scan(child)
    _scan(root)
    if not occluders:
        return (legacy, None)
    blocked = sorted(((max(b['y1'], sy1), min(b['y2'], sy2)) for _, b in occluders if b['y1'] < sy2 and b['y2'] > sy1))
    bands, cur = ([], sy1)
    for by1, by2 in blocked:
        if by1 > cur:
            bands.append((cur, min(by1, sy2)))
        cur = max(cur, by2)
    if cur < sy2:
        bands.append((cur, sy2))
    min_band = max(_LIVE_BAND_MIN_PX, _LIVE_BAND_MIN_RATIO * sh)
    usable = [(a, b) for a, b in bands if b - a >= min_band]

    def _node_desc(attrs, b):
        ident = attrs.get('id') or attrs.get('key') or ''
        return '%s%s(y%d-%d)' % (attrs.get('type') or '?', '#' + str(ident) if ident else '', b['y1'], b['y2'])
    desc = '、'.join((_node_desc(a, b) for a, b in occluders[:3]))
    if len(occluders) > 3:
        desc += ' 等%d个' % len(occluders)
    if not usable:
        return (None, '滚动容器活区被非家族浮层全覆盖：%s——无可规避起点' % desc)
    if up:
        band = max(usable, key=lambda t: t[1])
        y = int(band[0] + (band[1] - band[0]) * 0.85)
        y = max(min(y, cap_y), band[0])
    else:
        band = min(usable, key=lambda t: t[0])
        y = int(band[0] + (band[1] - band[0]) * 0.15)
        y = min(max(y, min_y), max(band[1] - 1, band[0]))
    cause = '起点 y%d 落入浮层' % legacy if point_hit else '浮层 %s 压盖容器' % desc
    return (y, '%s%s，活区 y%d-%d，起点 y%d→y%d' % (cause, ' %s' % desc if point_hit else '', band[0], band[1], legacy, y))

class AdvancedOperations:

    def stop_app(self):
        """停止指定应用，不清除应用数据。"""
        import subprocess
        if not self.device_sn or not self.app_package:
            raise ValueError("device_sn and app_package are required")
        result = subprocess.run(["hdc", "-t", self.device_sn, "shell", "aa", "force-stop", self.app_package], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=15)
        output = result.stdout + result.stderr
        if result.returncode or "error" in output.lower() or "failed" in output.lower():
            raise RuntimeError("停止应用失败：" + output.strip())
        return True

    def start_app(self):
        if not self.app_package or not self.app_ability:
            raise ValueError('Explicit app_package and app_ability are required')
        self.driver.start_app(self.app_package, self.app_ability)
        return True

    def _device_class(self):
        return getattr(self, 'device_kind', 'unknown')

    def _rotation_allowed(self, rotation):
        return True
    VERTICAL_SWIPE_Y_MIN_RATIO = 0.1
    VERTICAL_SWIPE_Y_MAX_RATIO = 0.9
    HORIZONTAL_SWIPE_X_MIN_RATIO = 0.1
    HORIZONTAL_SWIPE_X_MAX_RATIO = 0.9

    def restart_to_anchor(self, anchor_key=None, anchor_text=None, anchor_timeout=25.0):
        """冷启动并验证本例起点（首页、登录页或引导页）。"""
        receipt = os.path.join(self.case_dir, 'start-anchor.json')
        if os.path.exists(receipt):
            os.remove(receipt)
        if not self.reset_to_home(home_anchor_key=anchor_key, home_anchor_text=anchor_text, anchor_timeout=anchor_timeout):
            return False
        locator = {'key': anchor_key} if anchor_key else {'text': anchor_text}
        root = self.dump_tree()
        require_visible_node(root, locator)
        evidence_dir = os.path.join(self.case_dir, 'diagnostics')
        os.makedirs(evidence_dir, exist_ok=True)
        tree = os.path.join(evidence_dir, 'start-anchor.json')
        shot = os.path.join(evidence_dir, 'start-anchor.jpeg')
        with open(tree, 'w', encoding='utf-8') as stream:
            json.dump(root, stream, ensure_ascii=False, indent=2)
        self.driver.capture_screen(shot, in_pc=True)
        with open(receipt, 'w', encoding='utf-8') as stream:
            json.dump({'anchor': locator, 'device_sn': self.device_sn, 'unique': True, 'cold_start_verified': True, 'verified_at': time.strftime('%Y-%m-%dT%H:%M:%S'), 'screenshot': os.path.relpath(shot, self.case_dir), 'layout_tree': os.path.relpath(tree, self.case_dir)}, stream, ensure_ascii=False, indent=2)
        return True

    def reset_to_home(self, home_anchor_key: str=None, home_anchor_text: str=None, max_back: int=5, wait_sec: float=1.0, anchor_timeout: float=25.0) -> bool:
        """每例强制停止并启动应用，等待唯一首页锚点；失败最多重试一次。"""
        if bool(home_anchor_key) == bool(home_anchor_text):
            raise ValueError('首页锚点必须且只能提供 home_anchor_key 或 home_anchor_text')
        selector = BY.key(home_anchor_key) if home_anchor_key else BY.text(home_anchor_text)
        for attempt in range(2):
            print(f'HOME_RESET: 冷启动 {attempt + 1}/2')
            try:
                stopped = subprocess.run(['hdc', '-t', self.device_sn, 'shell', 'aa', 'force-stop', self.app_package], capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=15)
                output = (stopped.stdout + stopped.stderr).strip()
                if stopped.returncode != 0 or 'error' in output.lower() or 'failed' in output.lower():
                    print(f'HOME_RESET_STOP_FAIL: {output}')
                    continue
                if not self.start_app():
                    continue
                deadline = time.monotonic() + max(0.0, anchor_timeout)
                while True:
                    try:
                        if self.require_visible({'key': home_anchor_key} if home_anchor_key else {'text': home_anchor_text}) is not None:
                            print('HOME_RESET_OK: 冷启动后唯一起始锚点可见')
                            return True
                    except Exception:
                        pass
                    if time.monotonic() >= deadline:
                        break
                    self.driver.wait(max(1, int(wait_sec)))
            except Exception as exc:
                print(f'HOME_RESET_RETRY: {exc}')
        print('HOME_RESET_FAIL: 两次冷启动均未确认稳定首页，停止本用例')
        return False

    def device_state(self) -> dict:
        """采集当前设备形态信号（对应原 <device_state> 注入）。"""
        w, h = self.driver.get_display_size()
        observed = query_device_form(self.device_sn, registry_path=getattr(self, 'device_registry_path', None))
        return {'device_sn': self.device_sn, 'display_width': w, 'display_height': h,
                'orientation': 'landscape' if w > h else 'portrait',
                'rotation': str(self.driver.get_display_rotation()),
                'fold_state': observed['fold_state'], 'density': density_for(self.device_sn, w, h),
                'dms': observed['dms'], 'screens': observed['screens']}

    def _swipe_start_cap(self, screen_h: int) -> int:
        """上滑起点 y 的 90% 屏高上限（全局规则4 强制）。"""
        w, h = self.driver.get_display_size()
        cap = SWIPE_START_Y_CAP.get((w, h), int(h * self.VERTICAL_SWIPE_Y_MAX_RATIO))
        return min(int(screen_h), cap) if screen_h else cap

    def _swipe_start_min_y(self, screen_h: int) -> int:
        """下滑起点 y 的 10% 屏高下限（避开顶部状态栏）。"""
        return int(screen_h * self.VERTICAL_SWIPE_Y_MIN_RATIO)

    def _swipe_start_min_x(self, screen_w: int) -> int:
        """水平滑动起点 x 的 10% 屏宽下限（避开左侧边缘）。"""
        return int(screen_w * self.HORIZONTAL_SWIPE_X_MIN_RATIO)

    def _swipe_start_max_x(self, screen_w: int) -> int:
        """水平滑动起点 x 的 90% 屏宽上限（避开右侧边缘）。"""
        return int(screen_w * self.HORIZONTAL_SWIPE_X_MAX_RATIO)

    def find_scroll_bounds(self) -> dict:
        """从布局树找主垂直滚动容器 bounds（宽>80%屏宽 且 高>30%屏高）。"""
        w, h = self.driver.get_display_size()
        tree_file = os.path.join(self.tree_dir, '_probe.json')
        self.driver.UiTree.dump_to_file(tree_file)
        best = None
        with open(tree_file, encoding='utf-8') as f:
            root = json.load(f)

        def walk(node):
            nonlocal best
            attrs = node.get('attributes', {})
            b = self._parse_bounds(attrs.get('bounds', ''))
            t = (attrs.get('type') or '').lower()
            scrollable = attrs.get('scrollable') in (True, 'true', 'True', 1)
            if b and (scrollable or 'scroll' in t or 'list' in t or ('grid' in t)):
                bw, bh = (b['x2'] - b['x1'], b['y2'] - b['y1'])
                if bw > 0.8 * w and bh > 0.3 * h:
                    if best is None or bh > best['y2'] - best['y1']:
                        best = b
            for child in node.get('children', []):
                walk(child)
        walk(root)
        return best

    def _swipe_start_y(self, bounds, direction, screen_w, screen_h, fresh_probe=True):
        """v2.2.83：滑动起点统一入口（屏级护栏 + 容器级活区）。"""
        bh = bounds['y2'] - bounds['y1']
        if direction == 'down':
            legacy = int(max(bounds['y1'] + bh * 0.15, self._swipe_start_min_y(screen_h)))
        else:
            legacy = int(min(bounds['y1'] + bh * 0.85, self._swipe_start_cap(screen_h)))
        if not fresh_probe or os.environ.get('HYPIUM_SWIPE_LIVE_ZONE', '1') == '0':
            return legacy
        tree_file = os.path.join(self.tree_dir, '_probe.json')
        try:
            with open(tree_file, encoding='utf-8') as f:
                root = json.load(f)
        except (OSError, ValueError):
            return legacy
        y, note = _live_swipe_start(root, bounds, direction, screen_w, screen_h, self._swipe_start_cap(screen_h), self._swipe_start_min_y(screen_h))
        if note is None:
            return legacy if y is None else y
        if y is None:
            self._sig('SWIPE_OCCLUDED_FATAL', 'SWIPE_OCCLUDED_FATAL: %s；起点回退旧公式 y%d——零位移证据不可用于「无溢出」结论，判定侧注意（证据无效 ≠ 页面缺陷）' % (note, legacy))
            return legacy
        self._sig('SWIPE_START_OCCLUDED', 'SWIPE_START_OCCLUDED: %s' % note)
        return y

    def find_horizontal_scroll_bounds(self) -> dict:
        """从布局树找主水平滚动容器 bounds（高>20%屏高 且 宽<屏宽80%，或水平 scrollable）。"""
        w, h = self.driver.get_display_size()
        tree_file = os.path.join(self.tree_dir, '_probe.json')
        self.driver.UiTree.dump_to_file(tree_file)
        best = None
        with open(tree_file, encoding='utf-8') as f:
            root = json.load(f)

        def walk(node):
            nonlocal best
            attrs = node.get('attributes', {})
            b = self._parse_bounds(attrs.get('bounds', ''))
            t = (attrs.get('type') or '').lower()
            scrollable = attrs.get('scrollable') in (True, 'true', 'True', 1)
            if b and (scrollable or 'scroll' in t or 'list' in t or ('grid' in t)):
                bw, bh = (b['x2'] - b['x1'], b['y2'] - b['y1'])
                if bw < 0.8 * w and bh < 0.2 * h or (bw > w * 0.5 and bh < 0.3 * h):
                    if best is None or bw > best['x2'] - best['x1']:
                        best = b
            for child in node.get('children', []):
                walk(child)
        walk(root)
        return best

    @staticmethod
    def _parse_bounds(s: str) -> dict:
        return _parse_bounds(s)

    def swipe(self, direction: str, bounds: dict=None) -> bool:
        """在滚动容器 bounds 内按全局规则4 滑动（hypium 高级 swipe API 实现）。"""
        fresh = bounds is None
        bounds = bounds or self.find_scroll_bounds()
        w, h = self.driver.get_display_size()
        if bounds is None:
            bounds = {'x1': 0, 'y1': int(h * 0.4), 'x2': w, 'y2': int(h * 0.7)}
        cx = (bounds['x1'] + bounds['x2']) // 2
        bh = bounds['y2'] - bounds['y1']
        dist_pct = max(10, min(90, round(bh * 0.7 / h * 100)))
        d = 'DOWN' if direction == 'down' else 'UP'
        sy = self._swipe_start_y(bounds, direction, w, h, fresh_probe=fresh)
        self.driver.swipe(d, distance=dist_pct, start_point=(cx, int(sy)), swipe_time=0.4)
        return True

    def _sig(self, tag: str, msg: str):
        """执行信号双写：stdout 照旧 + 追加 tag 行到 case_dir/swipe_signals.log。"""
        print(msg)
        try:
            with open(self.swipe_signals_file, 'a', encoding='utf-8') as f:
                f.write(tag + '\n')
        except OSError:
            pass

    def swipe_verified(self, direction: str, max_tries: int=3, settle_sec: float=1.5, pin: str=None, page_guard=None, anchor: str=None) -> bool:
        """滑动 + 位移验证重试（v2.2.58 L2 手势加固，三态判定）。"""
        w, h = self.driver.get_display_size()

        def _app_sig(s: str) -> str:
            return s.split('|WindowScene|')[0]
        if pin in ('top', 'bottom'):
            self.scroll_to_edge('down' if pin == 'top' else 'up', page_guard=page_guard)
        if pin == 'top' and self._tree_has_type('Refresh'):
            print('SWIPE_REFRESH_SETTLE: 检测到 Refresh 组件，等待刷新落定再取基线')
            prev, stable, waited = (_app_sig(self._content_sig()), 0, 0.0)
            while waited < 12.0 and stable < 2:
                self.wait(1.5)
                waited += 1.5
                cur = _app_sig(self._content_sig())
                stable = stable + 1 if cur == prev else 0
                prev = cur
        base = _app_sig(self._content_sig())
        anchor_y = None
        if anchor is not None:
            anchor_y = self._tree_text_bounds(anchor)
            if anchor_y is None and pin in ('top', 'bottom'):
                print('SWIPE_ANCHOR_MISS: 锚点 %r 未找到，补边缘滑动确认（stale 误判到边实为 no-op）' % anchor)
                d_edge = 'down' if pin == 'top' else 'up'
                for _ in range(5):
                    self.swipe(d_edge)
                    self.wait(settle_sec)
                    anchor_y = self._tree_text_bounds(anchor)
                    if anchor_y is not None:
                        self._sig('SWIPE_ANCHOR_RECOVERED', 'SWIPE_ANCHOR_RECOVERED: 边缘滑动后锚点已入屏')
                        break
                base = _app_sig(self._content_sig())
            if anchor_y is None:
                self._sig('SWIPE_ANCHOR_FALLBACK', 'SWIPE_ANCHOR_FALLBACK: 锚点 %r 仍未找到，退回整树签名对比' % anchor)
        variants = [dict(swipe_time=0.4, dx=0.0), dict(swipe_time=0.8, dx=0.12), dict(swipe_time=1.2, dx=-0.12)]
        for i in range(max_tries):
            v = variants[min(i, len(variants) - 1)]
            bounds = self.find_scroll_bounds()
            if bounds is None:
                bounds = {'x1': 0, 'y1': int(h * 0.4), 'x2': w, 'y2': int(h * 0.7)}
            bh = bounds['y2'] - bounds['y1']
            dist_pct = max(10, min(90, round(bh * 0.7 / h * 100)))
            cx = int((bounds['x1'] + bounds['x2']) / 2 + v['dx'] * w)
            d = 'DOWN' if direction == 'down' else 'UP'
            sy = self._swipe_start_y(bounds, direction, w, h)
            self.driver.swipe(d, distance=dist_pct, start_point=(cx, int(sy)), swipe_time=v['swipe_time'])
            self.wait(settle_sec)
            if page_guard is not None and (not self._guard_ok(page_guard)):
                self._sig('SWIPE_NAV_HIJACK', 'SWIPE_NAV_HIJACK: 第 %d 次滑动后页面锚点失守（疑似被外层页签/抽屉认领），回滚' % (i + 1))
                self.swipe('down' if direction == 'up' else 'up')
                self.wait(settle_sec)
                if not self._guard_ok(page_guard):
                    try:
                        self.driver.press_back()
                    except Exception:
                        pass
                    self.wait(2)
                rb = self._guard_ok(page_guard)
                self._sig('SWIPE_NAV_ROLLBACK_OK' if rb else 'SWIPE_NAV_ROLLBACK_FAIL', 'SWIPE_NAV_%s' % ('ROLLBACK_OK' if rb else 'ROLLBACK_FAIL'))
                return False
            if anchor_y is not None:
                nb = self._tree_text_bounds(anchor)
                if nb is None:
                    self._sig('SWIPE_VERIFIED_ANCHOR_OFFSCREEN', 'SWIPE_VERIFIED: 第 %d 次滑动锚点已离屏——真实滚动' % (i + 1))
                    return True
                dy = anchor_y[0] - nb[0]
                if abs(dy) >= 30:
                    self._sig('SWIPE_VERIFIED_ANCHOR_MOVE', 'SWIPE_VERIFIED: 第 %d 次滑动锚点位移 %dpx——真实滚动' % (i + 1, dy))
                    return True
                self._sig('SWIPE_RETRY', 'SWIPE_RETRY: 第 %d 次滑动锚点零位移，换参重试' % (i + 1))
                continue
            cur = _app_sig(self._content_sig())
            if cur != base:
                self._sig('SWIPE_VERIFIED_SIG', 'SWIPE_VERIFIED: 第 %d 次滑动产生内容位移（签名已变化）' % (i + 1))
                return True
            self._sig('SWIPE_RETRY', 'SWIPE_RETRY: 第 %d 次滑动零位移（手势被抢占疑似），换参重试' % (i + 1))
        self._sig('SWIPE_UNVERIFIED', 'SWIPE_UNVERIFIED: %d 次滑动均零位移——证据对无效风险，判定侧注意' % max_tries)
        return False

    def swipe_horizontal(self, direction: str, bounds: dict=None) -> bool:
        """在滚动容器 bounds 内水平滑动（hypium 高级 swipe API 实现）。"""
        bounds = bounds or self.find_horizontal_scroll_bounds()
        w, h = self.driver.get_display_size()
        if bounds is None:
            bounds = {'x1': int(w * 0.4), 'y1': 0, 'x2': int(w * 0.7), 'y2': h}
        cy = (bounds['y1'] + bounds['y2']) // 2
        bw = bounds['x2'] - bounds['x1']
        dist_pct = max(10, min(90, round(bw * 0.7 / w * 100)))
        x_min = self._swipe_start_min_x(w)
        x_max = self._swipe_start_max_x(w)
        if direction == 'left':
            d = 'LEFT'
            sx = min(bounds['x1'] + bw * 0.85, x_max)
        else:
            d = 'RIGHT'
            sx = max(bounds['x1'] + bw * 0.15, x_min)
        sx = max(x_min, min(x_max, int(sx)))
        self.driver.swipe(d, distance=dist_pct, start_point=(sx, cy), swipe_time=0.4)
        return True

    def _content_sig(self) -> str:
        """当前视口内容指纹：布局树可见节点 (type,key,text,bounds) 摘要。"""
        tree_file = os.path.join(self.tree_dir, '_sig.json')
        self.driver.UiTree.dump_to_file(tree_file)
        parts = []

        def walk(node):
            attrs = node.get('attributes', {})
            if attrs.get('visible', True) not in (False, 'false'):
                parts.append('%s|%s|%s|%s' % (attrs.get('type'), attrs.get('key'), attrs.get('text'), attrs.get('bounds')))
            for child in node.get('children', []):
                walk(child)
        with open(tree_file, encoding='utf-8') as f:
            walk(json.load(f))
        return '|'.join(parts)

    def _iter_visible_attrs(self):
        """dump 当前布局树并逐节点 yield 可见节点 attributes（v2.2.58 锚点/Refresh 探查用）。"""
        tree_file = os.path.join(self.tree_dir, '_sig.json')
        self.driver.UiTree.dump_to_file(tree_file)
        with open(tree_file, encoding='utf-8') as f:
            root = json.load(f)
        stack = [root]
        while stack:
            n = stack.pop()
            if not isinstance(n, dict):
                continue
            a = n.get('attributes', {}) or {}
            if a.get('visible', True) not in (False, 'false', 0):
                yield a
            stack.extend(n.get('children', []))

    def _tree_has_type(self, type_name: str) -> bool:
        """布局树是否含指定类型的可见节点（如 Refresh——下拉刷新容器包裹 List 时，"""
        return any((a.get('type') == type_name for a in self._iter_visible_attrs()))

    def _tree_text_bounds(self, text: str):
        """找 text 精确匹配的可见节点，返回 (y1, y2)；找不到返回 None（锚点位移判据用）。"""
        for a in self._iter_visible_attrs():
            if a.get('text') == text:
                m = re.match('\\[\\d+,(\\d+)\\]\\[\\d+,(\\d+)\\]', str(a.get('bounds') or ''))
                if m:
                    return (int(m.group(1)), int(m.group(2)))
        return None

    def scroll_to_edge(self, direction: str, max_rounds: int=15, stable_n: int=2, settle_sec: float=2.0, on_screen=None, page_guard=None) -> int:
        """滑动到页面顶部/底部，代码化停滞判定（连续 stable_n 次无主体内容变化即停）。"""
        rounds = 0
        stale = 0
        prev = self._content_sig()
        while rounds < max_rounds and stale < stable_n:
            self.swipe(direction)
            rounds += 1
            self.wait(settle_sec)
            if page_guard is not None and (not self._guard_ok(page_guard)):
                print('PAGE_DRIFT: 页面守恒锚点消失（第 %d 轮滑动后）——尝试 BACK 回页' % rounds)
                try:
                    self.driver.press_back()
                except Exception:
                    pass
                self.wait(2)
                if not self._guard_ok(page_guard):
                    print('PAGE_DRIFT: BACK 未恢复锚点，停止滚动（已滑动 %d 轮）' % rounds)
                    break
                print('PAGE_DRIFT: 已回页，继续滚动')
            cur = self._content_sig()
            if on_screen:
                on_screen(rounds)
            stale = stale + 1 if cur == prev else 0
            prev = cur
        return rounds

    def _guard_ok(self, guard) -> bool:
        try:
            return self.driver.find_component(guard) is not None
        except Exception:
            return False

    def click_sibling_image(self, text: str, wait_sec: float=2.0, retries: int=3, wait_after: float=2.0) -> bool:
        """树相对定位点击「文本 + 右箭头」入口行（v2.2.63 事故根治，替代坐标猜算）。"""
        deadline = retries + 1
        last_note = '锚点文本未出现在树中'
        for attempt in range(1, deadline + 1):
            try:
                root = self.dump_tree()
            except Exception as e:
                last_note = f'树 dump 失败: {e}'
                root = None
            if root is not None:
                node, parent = find_text_node(root, text)
                if node is not None:
                    desc, pt = sibling_click_target(node, parent)
                    if pt is None:
                        raise NavigationLost(f'锚点 {text!r} 找到但无可点击目标（兄弟无小图箭头、父容器无 bounds——检查页面结构或改用 BY.id 定位）', expected=f'{text!r} 入口行可点击', actual=desc or '无可点目标')
                    try:
                        self.driver.click(pt)
                    except Exception as e:
                        raise NavigationLost(f'点击 {text!r} 入口 {desc} @ {pt} 派发失败: {e}', expected=f'点击 {desc}', actual=f'派发异常 {e}')
                    self.driver.wait(max(1, int(wait_after)))
                    print(f'NAV_CLICK: {text!r} → {desc} @ {pt}')
                    return True
                last_note = f'锚点文本 {text!r} 未出现在树中'
            if attempt < deadline:
                self.driver.wait(max(1, int(wait_sec)))
        raise NavigationLost(f'导航锚点未找到（重试 {deadline} 次）: {last_note}', expected=f'页面出现文本 {text!r}', actual=last_note)

    def guard_navigation(self, gone_texts=(), appear_texts=(), timeout: float=8.0, poll: float=1.0, where: str='') -> bool:
        """导航守卫（v2.2.63）：断言「离开页签名已消失」和/或「目标页签名已出现」。"""
        where = where or (gone_texts and f'离开[{gone_texts[0]}]') or (f'抵达[{appear_texts[0]}]' if appear_texts else '导航')
        pending_gone, pending_appear = (set(gone_texts), set(appear_texts))
        rounds = 0
        while pending_gone or pending_appear:
            rounds += 1
            for t in list(pending_gone):
                if not self._guard_ok(BY.text(t)):
                    pending_gone.discard(t)
            for t in list(pending_appear):
                if self._guard_ok(BY.text(t)):
                    pending_appear.discard(t)
            if not (pending_gone or pending_appear):
                break
            if rounds * poll >= timeout:
                exp = '; '.join(filter(None, [f'应消失: {sorted(pending_gone)}' if pending_gone else '', f'应出现: {sorted(pending_appear)}' if pending_appear else '']))
                raise NavigationLost(f'导航守卫失守（{where}，等待 {rounds * poll:.0f}s）: {exp}', expected=exp, actual='点击已发出但页面签名未翻转——大概率未触发导航（坐标落空白/控件不可点）或目标页加载超时')
            self.driver.wait(max(1, int(poll)))
        print(f'NAV_GUARD_OK: {where}（{rounds} 轮）')
        return True

    def fold_state(self) -> tuple:
        """当前开合态（v2.2.28；v2.2.36 DMS-first；v2.2.37 两层 full）：(state, screens)。"""
        return query_fold_state(self.device_sn, registry_path=getattr(self, 'device_registry_path', None))

    def set_fold_state(self, target: str, timeout: float=FOLD_STATE_TIMEOUT) -> bool:
        """软件开合切换（v2.2.28 Mate X5 实证；v2.2.36 DMS 词表确认+幂等预检；"""
        extra_forms = load_extra_forms_config(self.device_sn, registry_path=getattr(self, 'device_registry_path', None))
        if target not in FOLD_TARGETS and target not in extra_forms:
            raise ValueError(f'target 须为 {FOLD_TARGETS} 或本机 extra_forms {tuple(extra_forms)}，收到 {target!r}')
        accept = {target} | set(load_confirm_aliases(self.device_sn, registry_path=getattr(self, 'device_registry_path', None)).get(target, ()))
        service, args = load_fold_cmd_config(self.device_sn, registry_path=getattr(self, 'device_registry_path', None))
        full_cfg = load_full_form_config(self.device_sn, registry_path=getattr(self, 'device_registry_path', None))
        state, _ = self.fold_state()
        if state in accept:
            return True  # 已在目标状态，不需要切换命令标定。
        if target == 'full' and (not full_cfg):
            print('FOLD_FULL_UNSUPPORTED: 本机无 full_form 配置（registry fold_control per_device/full_form——三折 G 显示形态专属，v2.2.37）')
            return False
        self.wake_device()
        self.wait(1)
        if target == 'full':
            return self._set_fold_full(full_cfg, service, timeout)
        if target in extra_forms:
            arg = extra_forms[target]['arg']
            out = hdc_shell(self.device_sn, ['hidumper', '-s', service, '-a', arg])
            if not out.strip():
                print(f'FOLD_CMD_EMPTY: hidumper -s {service} -a {arg} 无回显——本机不支持')
                return False
            deadline = time.time() + timeout
            state = None
            while time.time() < deadline:
                self.wait(FOLD_STATE_POLL)
                state, _ = self.fold_state()
                if state == 'screen_off':
                    self.wake_device()
                    continue
                if state is None:
                    break
                if state in accept:
                    self._fold_switched = True
                    return True
            print(f'FOLD_STATE_TIMEOUT: 目标 {target}（别名 {sorted(accept - {target})}） 未确认（当前 {state}，命令 hidumper -s {service} -a {arg}）')
            return False
        out = hdc_shell(self.device_sn, ['hidumper', '-s', service, '-a', args[target]])
        if not out.strip():
            print(f'FOLD_CMD_EMPTY: hidumper -s {service} -a {args[target]} 无回显——本机不支持')
            return False
        dms_engaged = classify_fold_dms(parse_dms_state(dms_dump(self.device_sn)).get('physical_fold')) is not None
        if target == 'half' and (not dms_engaged):
            self.wait(2)
            state, _ = self.fold_state()
            ok = state in accept
            if ok:
                self._fold_switched = True
            else:
                print(f'FOLD_HALF_UNVERIFIED: 半折态无法确认（state={state}）')
            return ok
        deadline = time.time() + timeout
        state = None
        while time.time() < deadline:
            self.wait(FOLD_STATE_POLL)
            state, _ = self.fold_state()
            if state == 'screen_off':
                self.wake_device()
                continue
            if state is None:
                break
            if state in accept:
                self._fold_switched = True
                return True
        print(f'FOLD_STATE_TIMEOUT: 目标 {target}（别名 {sorted(accept - {target})}） 未确认（当前 {state}，命令 hidumper -s {service} -a {args[target]}）')
        return False

    def _set_fold_full(self, full_cfg: dict, service: str, timeout: float=FOLD_STATE_TIMEOUT) -> bool:
        """三折 G 显示形态直达（v2.2.37，set_fold_state('full') 分支实现）。"""
        state, _ = self.fold_state()
        if state not in ('expanded', 'full'):
            if not self.set_fold_state('expanded'):
                return False
        out = hdc_shell(self.device_sn, ['hidumper', '-s', service, '-a', full_cfg['arg']])
        if not out.strip():
            print(f"FOLD_CMD_EMPTY: hidumper -s {service} -a {full_cfg['arg']} 无回显——本机不支持")
            return False
        deadline = time.time() + timeout
        state = None
        while time.time() < deadline:
            self.wait(FOLD_STATE_POLL)
            state, _ = self.fold_state()
            if state == 'screen_off':
                self.wake_device()
                continue
            if state is None:
                break
            if state == 'full':
                self._fold_switched = True
                return True
        print(f"FOLD_STATE_TIMEOUT: 目标 full 未确认（当前 {state}，命令 hidumper -s {service} -a {full_cfg['arg']}）")
        return False

    def _read_display_aspect(self) -> tuple:
        """读回当前朝向：(portrait, w, h, dms_state)。"""
        st = parse_dms_state(dms_dump(self.device_sn))
        dms_p, w, h = (None, 0, 0)
        if st.get('bounds'):
            w, h = st['bounds']
            if w and h:
                dms_p = w < h
        if st.get('orientation') is not None and dms_p is not None:
            if _orientation_is_portrait(st['orientation']) != dms_p:
                return (None, w, h, st)
        try:
            rw, rh = self.driver.get_display_size()
            rpc_p = rw < rh if rw and rh else None
        except Exception:
            rpc_p = None
        if dms_p is not None and rpc_p is not None and (dms_p != rpc_p):
            return (None, w, h, st)
        return (dms_p if dms_p is not None else rpc_p, w, h, st)

    def _dms_rotation_events(self) -> list:
        """当前 DMS 旋转事件列表（parse_dms_events；dump 失败回 []——回执通道"""
        try:
            return parse_dms_events(dms_dump(self.device_sn))
        except Exception:
            return []

    def _send_with_receipt(self, send_fn, wait_sec: float=ROTATION_MOTION_SETTLE) -> list:
        """发送命令并等待 DMS 回执：发送前快照事件列表 → send → 等待 → 新增"""
        before = self._dms_rotation_events()
        send_fn()
        self.wait(wait_sec)
        after = self._dms_rotation_events()
        if len(after) >= len(before):
            return after[len(before):]
        tail_ts = before[-1]['ts'] if before else ''
        return [e for e in after if e['ts'] > tail_ts]

    def _exec_rotation_step(self, step: dict, want_portrait: bool) -> tuple:
        """执行单个通道步骤（sa4607 直发 / uitest_rpc），返回 (receipt_events,"""
        ch = step.get('ch')

        def _send():
            if ch == 'uitest_rpc':
                try:
                    self.driver.set_display_rotation(str(step.get('arg') or 'ROTATION_90'))
                except Exception:
                    pass
            else:
                hdc_shell(self.device_sn, ['hidumper', '-s', '4607', '-a', str(step.get('arg') or '')])
        events = self._send_with_receipt(_send)
        self.wait(1)
        portrait, w, h, st = self._read_display_aspect()
        return (events, portrait, w, h, st)

    def _clamp_check(self, want_portrait: bool, hold_sec: float=2.5) -> bool:
        """app 层钳制检测（v2.2.47 语义反转）：DMS 层已达目标朝向而 app 层"""
        deadline = time.time() + hold_sec
        dms_hit = rpc_hold = False
        while time.time() < deadline:
            st = parse_dms_state(dms_dump(self.device_sn))
            if st.get('bounds'):
                bw, bh = st['bounds']
                if bw and bh and ((bw < bh) == want_portrait):
                    dms_hit = True
            try:
                rw, rh = self.driver.get_display_size()
                if rw and rh and ((rw < rh) != want_portrait):
                    rpc_hold = True
            except Exception:
                pass
            if dms_hit and rpc_hold:
                return True
            self.wait(0.5)
        return False

    def _rotation_table_path(self, want_portrait: bool) -> bool:
        """③ v2.2.47 表直连（FormExecutor 主体）：registry form_tables 按"""
        dtype = self._device_class()
        table = load_rotation_table(self.device_sn, registry_path=getattr(self, 'device_registry_path', None))
        orient = 'portrait' if want_portrait else 'landscape'
        entry = None
        if dtype == 'tablet':
            steps = [{'ch': 'uitest_rpc', 'arg': 'ROTATION_90' if not want_portrait else 'ROTATION_0'}]
            entry = {'steps': steps, 'verdict': ''}
        else:
            fold_state_now, _ = self.fold_state()
            entry = (table.get(fold_state_now or '') or {}).get(orient)
            if entry is None:
                return False
        steps = entry.get('steps') or []
        if not steps and want_portrait:
            return False
        receipt_any = False
        for step in steps:
            events, portrait, w, h, st = self._exec_rotation_step(step, want_portrait)
            if events:
                receipt_any = True
            if portrait is not None and portrait == want_portrait:
                self.wait(1)
                portrait2, w, h, st = self._read_display_aspect()
                if portrait2 is not None and portrait2 == want_portrait:
                    print(f"ROTATION_TABLE_OK: 通道表达成 {w}x{h}（ch={step.get('ch')}, arg={step.get('arg')}, 回执={len(events)} 事件）")
                    return True
                print(f'ROTATION_TABLE_DRIFT: 达成后 1s 复查回落（{portrait}→{portrait2}）——形态不稳定，重试一次')
                events2, portrait3, w, h, st = self._exec_rotation_step(step, want_portrait)
                if portrait3 is not None and portrait3 == want_portrait:
                    print(f'ROTATION_TABLE_OK: 重试后达成 {w}x{h}')
                    return True
                self._rotation_failure = ('form_unreachable', '形态不稳定（达成后自发回落——XT full 易失/铰链重同步标定实证）')
                return False
        verdict = entry.get('verdict') or ''
        if verdict == 'rotation_locked_by_app':
            self._rotation_failure = ('rotation_locked_by_app', '应用锁定竖屏（registry form_tables 标定实证 2026-09-29：旋转通道全部无回执 + 桌面层可达目标朝向 + 前台 app 拉回——两层归因，app 层主导）——真实发现，非执行链误报')
            print('ROTATION_TABLE_LOCKED: 通道无回执 + 标定归因=app 方向锁定（rotation_locked_by_app·真实发现）')
            return False
        if receipt_any:
            if self._clamp_check(want_portrait):
                self._rotation_failure = ('rotation_locked_by_app', f'应用锁定朝向（DMS 有回执但 app 层 get_display_size 持续钳制旧朝向 ≥2s——确凿证据）')
                print('ROTATION_APP_CLAMP: DMS 已转、app 层钳制不跟（rotation_locked_by_app·真实发现）')
                return False
            self._rotation_failure = ('rotation_channel_dead', '通道有回执但未达目标朝向（DMS 旋转未落到目标——受理但被钳制/忽略，无法归因 app vs 设备层——待人工复核）')
            print('ROTATION_TABLE_MISS: 有回执未达（rotation_channel_dead·待人工复核）')
            return False
        self._rotation_failure = ('rotation_channel_dead', '旋转通道无回执（RPC/-motion 全静默——无法归因 app vs 设备层，禁止下「不可达」结论，待人工复核）')
        print('ROTATION_TABLE_DEAD: 通道全静默无回执（rotation_channel_dead·待人工复核）')
        return False

    def try_rotate(self, rotation: str) -> bool:
        """尝试旋转到目标朝向（策略不支持/未达成返回 False，调用方按 skip 处理）。"""
        if rotation not in ('ROTATION_0', 'ROTATION_90', 'ROTATION_180', 'ROTATION_270'):
            raise ValueError("Unsupported rotation: " + str(rotation))
        want_portrait = rotation in ('ROTATION_0', 'ROTATION_180')
        portrait, w, h, st = self._read_display_aspect()
        if portrait is not None and portrait == want_portrait:
            return True
        self.wake_device()
        self.wait(1)
        dtype = self._device_class()
        self._rotation_failure = None
        if not self._rotation_allowed(rotation):
            return False
        fold_phys = st.get('physical_fold') or ''
        if 'HALF_FOLD' in fold_phys:
            print(f'ROTATION_POLICY_DENY: DMS PhysicalFoldStatus={fold_phys}（半折态，系统忽略旋转——live 实证）')
            self._rotation_failure = ('form_unreachable', f'半折态（{fold_phys}）拒绝旋转')
            return False
        if (st.get('fold_lock') or '') == 'LOCKED':
            print('ROTATION_POLICY_DENY: FoldLockStatus=LOCKED（用户锁定折叠布局），系统忽略旋转')
            self._rotation_failure = ('form_unreachable', 'FoldLockStatus=LOCKED 拒绝旋转')
            return False
        if self._rotation_table_path(want_portrait):
            return True
        if self._rotation_failure and self._rotation_failure[0] != 'rotation_channel_dead':
            return False
        self.driver.set_display_rotation_enabled(True)
        service_id, fold_args = load_fold_cmd_config(self.device_sn, registry_path=getattr(self, 'device_registry_path', None))
        motion_tpl = fold_args.get('motion') or '-motion,{n}'
        if '{n}' not in motion_tpl:
            motion_tpl = '-motion,{n}'
        target_idx = 0 if want_portrait else 1
        delta_map = getattr(self, '_posture_delta', None)
        if delta_map is None:
            delta_map = {}
            self._posture_delta = delta_map
        cur_idx = st.get('orientation')
        last_posture = None
        moved_ever = False
        receipt_ever = False
        for _ in range(ROTATION_MAX_SENDS):
            key = None
            if st.get('bounds'):
                bw, bh = st['bounds']
                if bw and bh:
                    key = (min(bw, bh), max(bw, bh))
            delta = delta_map.get(key) if key else None
            if delta is not None:
                posture_idx = (target_idx - delta) % 4
            elif last_posture is None:
                posture_idx = target_idx
            else:
                posture_idx = (last_posture + 1) % 4
            prev_idx, prev_portrait = (cur_idx, portrait)
            events = self._send_with_receipt(lambda idx=posture_idx: send_posture(self.device_sn, idx, service_id=service_id), wait_sec=ROTATION_MOTION_SETTLE)
            if events:
                receipt_ever = True
            last_posture = posture_idx
            portrait, w, h, st = self._read_display_aspect()
            cur_idx = st.get('orientation')
            if cur_idx is not None and prev_idx is not None and (cur_idx != prev_idx):
                moved_ever = True
                if key:
                    delta_map[key] = (cur_idx - posture_idx) % 4
                    print(f'ROTATION_MOTION_CALIB: 折叠形态 {key} 姿态错位 delta={delta_map[key]}（display {prev_idx}→{cur_idx}）')
            elif portrait is not None and prev_portrait is not None and (portrait != prev_portrait):
                moved_ever = True
            if portrait is not None and portrait == want_portrait:
                print(f'ROTATION_MOTION_OK: 姿态通道达成 {w}x{h}（posture={last_posture}, display_orientation={cur_idx}）')
                return True
        if portrait is not None and portrait == want_portrait:
            print(f'ROTATION_MOTION_OK: 姿态通道达成 {w}x{h}（posture={last_posture}, display_orientation={cur_idx}）')
            return True
        if dtype == 'foldable':
            cur_state, _ = self.fold_state()
            if cur_state == 'full' or cur_state in load_extra_forms_config(self.device_sn, registry_path=getattr(self, 'device_registry_path', None)):
                print(f'ROTATION_POSTURE_RESET_SKIP: 当前 {cur_state}（易失显示窗）——折叠往返会退出该窗口（易失性实证），跳过基底重置转人工辅助')
            else:
                print('ROTATION_POSTURE_RESET: -motion 循环未达——折叠往返重置姿态基底')
                if self.set_fold_state('folded') and self.set_fold_state('expanded'):
                    portrait, w, h, st = self._read_display_aspect()
                    if portrait is not None and portrait == want_portrait:
                        print(f'ROTATION_RESET_OK: 折叠往返后达成自然朝向 {w}x{h}')
                        return True
                    if not want_portrait:
                        key = None
                        if st.get('bounds'):
                            bw, bh = st['bounds']
                            if bw and bh:
                                key = (min(bw, bh), max(bw, bh))
                        delta = delta_map.get(key) if key else None
                        posture_idx = (target_idx - delta) % 4 if delta is not None else target_idx
                        send_posture(self.device_sn, posture_idx, service_id=service_id)
                        self.wait(ROTATION_MOTION_SETTLE)
                        portrait, w, h, st = self._read_display_aspect()
                        if portrait is not None and portrait == want_portrait:
                            print(f'ROTATION_MOTION_OK: 重置基底后注入达成 {w}x{h}（posture={posture_idx}）')
                            return True
        if moved_ever:
            print('ROTATION_MOTION_UNREACHED: 姿态通道有响应但未达成目标朝向（疑似被前台容器拉回）——转入分型判定')
        elif receipt_ever:
            print('ROTATION_MOTION_UNREACHED: 姿态注入有 DMS 回执但显示未变——转入分型判定')
        else:
            print('ROTATION_MOTION_IGNORED: 姿态注入无响应（模拟器 no-op / 前台 app 钳制 / 铰链未平——harmonyrun 同款语义）——转入分型判定')
        if (moved_ever or receipt_ever) and self._clamp_check(want_portrait):
            self._rotation_failure = ('rotation_locked_by_app', '应用锁定朝向（legacy 通道有响应但 app 层 get_display_size 持续钳制旧朝向 ≥2s——DMS/RPC 双源分歧签名）')
            print('ROTATION_APP_CLAMP: 通道有响应、app 层钳制不跟（rotation_locked_by_app·真实发现）')
            return False
        self._rotation_failure = ('rotation_channel_dead', f"旋转通道未达成（{('有响应' if moved_ever or receipt_ever else '全静默')}——无法归因 app vs 设备层，待人工复核）")
        try:
            assist = float(os.environ.get('HYPIUM_ROTATION_ASSIST', ROTATION_ASSIST_TIMEOUT_DEFAULT))
        except (TypeError, ValueError):
            assist = ROTATION_ASSIST_TIMEOUT_DEFAULT
        if assist <= 0:
            return False
        target = '竖屏（宽<高）' if want_portrait else '横屏（宽>高）'
        print(f'ROTATION_ASSIST: 软件旋转全方向无效（折叠屏常见——设备层传感器驱动 / app 层前台容器钳制）。请手动将设备物理旋转至{target}并保持；若旋转被拉回即 app 前台钳制（将如实记 blocked）。轮询宽高比，最多 {int(assist)}s（HYPIUM_ROTATION_ASSIST=0 关闭）……')
        deadline = time.time() + assist
        reported = time.time()
        w = h = 0
        while time.time() < deadline:
            self.wait(ROTATION_ASSIST_POLL)
            w, h = self.driver.get_display_size()
            if (w < h) == want_portrait:
                print(f'ROTATION_ASSIST_OK: 达成 {w}x{h}（操作者物理旋转，真实传感器路径）——请保持姿态至本用例结束')
                return True
            if time.time() - reported >= 10:
                print(f'ROTATION_ASSIST_WAIT: 当前 {w}x{h}，目标 {target}')
                reported = time.time()
        print(f'ROTATION_ASSIST_TIMEOUT: {int(assist)}s 内未达成（最后 {w}x{h}）——人工亦不可达，按形态未达处理（B4 诚实 blocked）')
        self._rotation_failure = ('assist_timeout', f'人工辅助 {int(assist)}s 未达成（最后 {w}x{h}）')
        return False
