"""设备动作、功能断言与取证；不选择CSV范围，不做视觉判定。"""
import hashlib
import json
import math
import os
import shutil
import re
import struct
import time
import zlib
from pathlib import Path
from case_data import execute_steps


def configure_hdc(command):
    """Hypium's 'hdc' argument is a connector type; select its executable through PATH."""
    executable = shutil.which(command)
    if not executable: raise RuntimeError('指定HDC不可执行: ' + command)
    selected = Path(executable).resolve(strict=True)
    os.environ['PATH'] = str(selected.parent) + os.pathsep + os.environ.get('PATH', '')
    resolved = shutil.which('hdc')
    if not resolved or not os.path.samefile(resolved, selected):
        raise RuntimeError('Hypium的hdc解析结果与冻结命令不一致')
    return str(selected)


def digest(file):
    return hashlib.sha256(Path(file).read_bytes()).hexdigest()


def write_json(file, value):
    Path(file).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def validate_image(file):
    """PNG必须具备完整分块/CRC/像素流；其他格式用Pillow实际解码。"""
    data = Path(file).read_bytes()
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        offset, streams, ended, header = 8, [], False, None
        while offset < len(data):
            if offset + 12 > len(data): raise ValueError('PNG分块截断')
            length = struct.unpack('>I', data[offset:offset + 4])[0]
            kind = data[offset + 4:offset + 8]
            end = offset + 8 + length
            if end + 4 > len(data): raise ValueError('PNG数据截断')
            content = data[offset + 8:end]
            if zlib.crc32(kind + content) & 0xffffffff != struct.unpack('>I', data[end:end + 4])[0]:
                raise ValueError('PNG校验失败')
            if kind == b'IHDR': header = struct.unpack('>IIBBBBB', content)
            if kind == b'IDAT': streams.append(content)
            offset = end + 4
            if kind == b'IEND': ended = True; break
        if not ended or offset != len(data) or not header: raise ValueError('PNG结构不完整')
        pixels = zlib.decompress(b''.join(streams))
        width, height, depth, color, compression, filtering, interlace = header
        if not width or not height or compression or filtering: raise ValueError('PNG图像头无效')
        valid_depths = {0: {1, 2, 4, 8, 16}, 2: {8, 16}, 3: {1, 2, 4, 8}, 4: {8, 16}, 6: {8, 16}}
        if depth not in valid_depths.get(color, set()): raise ValueError('PNG位深/颜色组合无效')
        if not interlace:
            channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}.get(color)
            if channels is None: raise ValueError('PNG颜色类型无效')
            stride = (width * channels * depth + 7) // 8 + 1
            if len(pixels) != stride * height or any(pixels[i] > 4 for i in range(0, len(pixels), stride)):
                raise ValueError('PNG像素流不完整')
        if interlace or depth != 8 or color == 3:
            from PIL import Image
            with Image.open(file) as img: img.verify()
            with Image.open(file) as img: img.load()
        else:
            # 无第三方包的fake-driver回归可验证8位直接颜色像素流；真实环境还实际解码。
            try:
                from PIL import Image
            except ImportError:
                Image = None
            if Image:
                with Image.open(file) as img: img.verify()
                with Image.open(file) as img: img.load()
        return 'png'
    from PIL import Image
    with Image.open(file) as img:
        img.verify()
    with Image.open(file) as img:
        img.load()
        if img.format != 'JPEG': raise ValueError('仅支持PNG/JPEG证据')
    if not data.endswith(b'\xff\xd9'): raise ValueError('JPEG数据截断')
    return 'jpeg'


def nodes(root):
    yield root
    for child in root.get('children', []): yield from nodes(child)


def bounds(node):
    value = (node.get('attributes') or {}).get('bounds', '')
    nums = re.findall(r'-?\d+', str(value))
    return tuple(map(int, nums)) if len(nums) == 4 else None


class MissingTargetError(RuntimeError):
    pass


class AmbiguousTargetError(RuntimeError):
    pass


class NavigationStepError(RuntimeError):
    def __init__(self, error, details):
        super().__init__(str(error))
        self.details = details


class StartupBlockedError(RuntimeError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def failure_detail(stage, error):
    cause = error.__cause__ if isinstance(error, NavigationStepError) and error.__cause__ else error
    name = type(cause).__name__
    message = str(cause)
    code = getattr(cause, 'code', None)
    if re.search(r'10106102|screen is locked|unlock screen failed|设备.*锁屏', message, re.I):
        code = 'DEVICE_LOCKED'
    elif re.search(r'device (?:is )?(?:offline|disconnected)|设备.*离线', message, re.I):
        code = 'DEVICE_OFFLINE'
    elif isinstance(cause, AmbiguousTargetError):
        code = 'LOCATOR_AMBIGUOUS'
    elif isinstance(cause, MissingTargetError):
        code = 'LOCATOR_NOT_FOUND'
    elif isinstance(cause, KeyError) and isinstance(error, NavigationStepError):
        code = 'NAVIGATION_FIELD_MISSING'
    return {'stage': stage, 'errorType': name, 'reasonCode': code or 'WORKER_BLOCKED'}


def visible_node(root, locator, scope=None, *, all_matches=False):
    viewport = bounds(root)
    if not viewport: raise RuntimeError('布局树缺少窗口范围')
    if not isinstance(locator, dict) or not locator or not set(locator) <= {'key', 'text', 'type', 'hint', 'contains'}:
        raise ValueError('定位器仅支持key/text/type/hint/contains')

    def find(base, selector, many=False):
        found = []
        def visit(n, visible=True):
            attrs = n.get('attributes', {})
            visible = visible and attrs.get('visible', True) not in (False, 'false', 0)
            box = bounds(n)
            in_view = box and box[2] > box[0] and box[3] > box[1] and min(box[2], viewport[2]) > max(box[0], viewport[0]) and min(box[3], viewport[3]) > max(box[1], viewport[1])
            match = all(attrs.get(k) == v for k, v in selector.items() if k != 'contains')
            if 'contains' in selector:
                match = match and any(all(x.get('attributes', {}).get(k) == v for k, v in selector['contains'].items()) for x in nodes(n))
            if visible and in_view and match: found.append(n)
            for child in n.get('children', []): visit(child, visible)
        visit(base)
        if 'contains' in selector:
            # 有源码依据的最小容器，不以同名控件数组的首个元素定位。
            found = [n for n in found if not any(other is not n and any(x is other for x in nodes(n)) for other in found)]
        if many: return found
        if len(found) > 1: raise AmbiguousTargetError(f'定位目标必须唯一可见，实际{len(found)}: {selector}')
        if not found: raise MissingTargetError(f'定位目标必须唯一可见，实际0: {selector}')
        return found[0]
    base = find(root, scope) if scope else root
    return find(base, locator, all_matches)


def optional_visible(root, locator, scope=None):
    try:
        return visible_node(root, locator, scope)
    except MissingTargetError:
        return None


def startup_candidates(root, preconditions):
    return [(entry, node) for entry in preconditions.get('startupPopups', [])
            if (node := optional_visible(root, entry['container'])) is not None]


def startup_frame(root, preconditions, candidates):
    if len(candidates) > 1:
        raise StartupBlockedError('STARTUP_POPUP_AMBIGUOUS', '多个已声明弹窗同时可见，无法确认当前操作对象')
    target = None if candidates else optional_visible(root, preconditions['startAnchor'], preconditions.get('startScope'))
    known = candidates[0][1] if candidates else target
    modal_types = {'Dialog', 'AlertDialog', 'CustomDialog', 'ActionSheet', 'Modal'}
    present = {node.get('attributes', {}).get('type') for node in nodes(root)} & modal_types
    if any(all(child is not known for child in nodes(node))
           for kind in present for node in visible_node(root, {'type': kind}, all_matches=True)):
        return 'STARTUP_UNKNOWN_OVERLAY', '起始页存在未声明的弹窗遮挡', None
    if not candidates:
        return ('READY', '', None) if target is not None else ('START_ANCHOR_TIMEOUT', '等待起始页超时', None)
    entry, container = candidates[0]
    identity = entry['id']
    button = optional_visible(root, entry['button'], entry['container'])
    if button is None:
        return 'STARTUP_BUTTON_NOT_FOUND', f'未找到弹窗的关闭按钮: {identity}', None
    attrs = button.get('attributes', {})
    if button is container or any(attrs.get(field) in (False, 'false', 0) for field in ('enabled', 'clickable')):
        raise StartupBlockedError('STARTUP_BUTTON_INVALID', f'弹窗关闭按钮当前不可操作: {identity}')
    left, top, right, bottom = bounds(button)
    x, y = (left + right) / 2, (top + bottom) / 2
    vleft, vtop, vright, vbottom = bounds(root)
    cleft, ctop, cright, cbottom = bounds(container)
    if not max(vleft, cleft) <= x < min(vright, cright) or not max(vtop, ctop) <= y < min(vbottom, cbottom):
        raise StartupBlockedError('STARTUP_BUTTON_INVALID', f'关闭按钮中心不在可见弹窗内: {identity}')
    return 'DISMISSIBLE', '', (entry, button)


def inspect_startup(root, cases):
    viewport = bounds(root) if isinstance(root, dict) else None
    results = []
    for case in cases:
        result = {'caseId': case['id'], 'status': 'PENDING'}
        results.append(result)
        if not viewport or viewport[2] <= viewport[0] or viewport[3] <= viewport[1]:
            result.update(code='LAYOUT_UNUSABLE', reason='原包启动布局缺少有效窗口范围')
            continue
        pre = case['preconditions']
        try:
            state, reason, action = startup_frame(root, pre, startup_candidates(root, pre))
            if action:
                result.update(code='STARTUP_DISMISSIBLE', popupId=action[0]['id'],
                              reason='已核对容器内关闭按钮，关闭后的起始页仍待确认')
            elif state != 'READY':
                if state == 'START_ANCHOR_TIMEOUT':
                    state, reason = 'START_ANCHOR_UNCONFIRMED', '该帧未见起始页锚点，可能仍在开屏或其他页面'
                result.update(code=state, reason=reason)
            else:
                missing = []
                for branch in case['branches']:
                    step = next(iter(branch['navigation']), None)
                    if step and step['action'] == 'launch':
                        selector = (case['phaseLocators'][step['phaseAnchor']]['before'] if step.get('phaseAnchor')
                                    else step['expectAnchor'])
                        try:
                            anchor = optional_visible(root, selector)
                        except AmbiguousTargetError as error:
                            raise AmbiguousTargetError(f"{branch['id']}/{step['id']} {error}") from error
                        if anchor is None:
                            missing.append({'branchId': branch['id'], 'stepId': step['id']})
                if missing:
                    result.update(code='LAUNCH_ANCHOR_UNCONFIRMED', branches=missing,
                                  reason='该帧已见起始锚点，尚未见首段 launch 的完成锚点')
                else:
                    result.update(status='READY', code='READY')
        except (AmbiguousTargetError, StartupBlockedError) as error:
            raise ValueError(f"{case['id']}/before 启动布局预查失败: {error}") from error
    return results


def observe_startup_layouts(driver, output):
    # One app launch, three observation points. Only the last layout is paired with a screenshot.
    layout = output / 'layout.json'
    driver.UiTree.dump_to_file(str(layout))
    latest = layout.read_bytes()
    for sample in (1, 2):
        time.sleep(2)
        driver.UiTree.dump_to_file(str(layout))
        current = layout.read_bytes()
        if current != latest:
            (output / f'startup-{sample}.json').write_bytes(latest)
        latest = current


class Operations:
    def __init__(self, driver, output, case, phase, run_id, attempt):
        self.driver, self.output, self.case, self.phase = driver, Path(output), case, phase
        self.run_id, self.attempt = run_id, attempt
        self.output.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.observations, self.captures, self.actions = [], [], []
        self.data_state = None
        self.branch = None
        self.branches = []
        self.route_index = 0
        self.triggered_at = None
        self.reset_at = None
        self.boundary_touches = []
        self.startup = None
        self.expected_bundle = None

    def record(self, action, **data):
        event = dict(action=action, time=time.time()); event.update(data)
        # Only persist diagnostics here. Assertions and screenshots have separate evidence files.
        if action == 'business-observation':
            event['result'] = {'present': data['result']['present']}
        if action in ('data-ready', 'assertion'):
            event.pop('actual', None)
            event.pop('expected', None)
        self.actions.append(event)
        with (self.output / 'actions.jsonl').open('a', encoding='utf-8') as stream:
            stream.write(json.dumps(event, ensure_ascii=False) + '\n')
        # Progress contains no input values or layout content; the parent owns deadlines.
        print(json.dumps({'runtimeProgress': action, 'branchId': self.branch['id'] if self.branch else None}), flush=True)

    def read_tree(self):
        self.record('query-start')
        file = self.output / '_query.json'
        self.driver.UiTree.dump_to_file(str(file))
        root = json.loads(file.read_text(encoding='utf-8'))
        if not isinstance(root, dict): raise ValueError('布局树不是对象')
        return root

    @staticmethod
    def action_kind(target):
        for node in nodes(target):
            attrs = node.get('attributes', {})
            for field in ('text', 'hint', 'accessibilityText'):
                label = str(attrs.get(field) or '').strip()
                for kind, pattern in (
                    ('manual', r'(?:确认|立即|微信|支付宝)?支付|清除(?:全部)?数据|pay now|clear data|验证码|人脸识别|指纹验证'),
                    ('agreement', r'同意(?:并继续|并使用|并登录|并接受)?|我已阅读并同意.*|接受(?:协议)?|accept(?: all)?|agree(?: and continue)?'),
                    ('permission', r'允许(?:本次|使用期间)?|仅本次允许|使用应用时允许|始终允许|allow'),
                    ('login', r'(?:华为账号|手机号|一键|确认|授权|立即|去)*登录|sign in|log in')):
                    if re.fullmatch(pattern, label, re.I):
                        return kind
        return None

    def tree(self):
        root = self.read_tree()
        if not self.expected_bundle:
            return root
        pre = self.case['preconditions']
        denied = pre.get('deniedActions', [])
        login_attempted = False
        for _ in range(8):
            login = self.branch.get('loginRequired', pre.get('loginRequired', False)) if self.branch else pre.get('loginRequired', False)
            if login and pre.get('loggedInAnchor') and optional_visible(root, pre['loggedInAnchor']):
                login = False
            labels = [str(n.get('attributes', {}).get('text') or '') for n in nodes(root)]
            if login and any(re.search(r'输入验证码|请输入短信码|人脸识别|验证指纹|指纹验证', t) for t in labels):
                raise StartupBlockedError('MANUAL_LOGIN', '需要人工身份验证，保留登录缺口')
            choices = []
            for node in nodes(root):
                attrs = node.get('attributes', {})
                label = attrs.get('text')
                if not label or attrs.get('enabled') in (False, 'false'):
                    continue
                kind = self.action_kind({'attributes': {'text': label}})
                if kind == 'agreement' and '登录' in label and not login:
                    continue
                if not kind or kind == 'manual' or (kind == 'login' and not login):
                    continue
                if kind == 'agreement' and not any(re.search(r'协议|隐私|条款|policy|terms', text, re.I) for text in labels):
                    continue
                target = optional_visible(root, {'text': label})
                if node is target:
                    choices.append((kind, target, label))
            # A login page may also be visible underneath the consent dialog.
            prompts = [x for x in choices if x[0] != 'login'] or choices
            if not prompts:
                if login_attempted and login and pre.get('loggedInAnchor'):
                    for _poll in range(20):
                        time.sleep(.1)
                        root = self.read_tree()
                        if optional_visible(root, pre['loggedInAnchor']):
                            break
                    else:
                        raise StartupBlockedError('LOGIN_REQUIRED', '登录状态未核实')
                return root
            if len(prompts) != 1:
                raise StartupBlockedError('AMBIGUOUS_PREREQUISITE', '无法确认唯一的前置动作')
            kind, target, label = prompts[0]
            login_attempted |= kind == 'login' or '登录' in label
            if kind in denied or (kind == 'agreement' and 'login' in denied and (login or '登录' in label)):
                raise StartupBlockedError('PREREQUISITE_DENIED', '用户已限制该前置动作')
            if kind == 'agreement' and any(re.search(r'支付|清除数据|扣款|自动续费', text) for text in labels):
                raise StartupBlockedError('SENSITIVE_ACTION', '需独立处理支付或数据操作')
            if kind == 'permission':
                windows = [root] if root.get('attributes', {}).get('bundleName') else root.get('children', [])
                if not any(w.get('attributes', {}).get('requestingBundleName') == self.expected_bundle
                           and any(n is target for n in nodes(w)) for w in windows):
                    raise StartupBlockedError('WINDOW_MISMATCH', '无法确认权限请求来源')
            self.check_window(root, target, prerequisite=kind)
            x, y, right, bottom = bounds(target)
            width, height = bounds(root)[2:]
            self.record('prerequisite', category=kind, policy='device-test-default')
            self.driver.click(((x+right)/2/width, (y+bottom)/2/height))
            for _poll in range(20):
                time.sleep(.1)
                root = self.read_tree()
                if not visible_node(root, {'text': label}, all_matches=True):
                    break
            else:
                self.record('prerequisite-result', category=kind, changed=False)
                raise StartupBlockedError('PREREQUISITE_UNCHANGED', '前置操作后界面未变化')
            self.record('prerequisite-result', category=kind, changed=True)
        raise StartupBlockedError('PREREQUISITE_LIMIT', '前置操作次数超限')

    def require_visible(self, locator, scope=None, root=None):
        root = root if root is not None else self.tree()
        return visible_node(root, locator, scope)

    def require_text(self, locator, expected, scope=None):
        node = self.require_visible(locator, scope)
        attributes = node['attributes']
        if 'text' not in attributes or attributes['text'] != expected:
            raise RuntimeError(f'目标控件初始文本不符: {locator}')
        self.record('target-text-verified', locator=locator)

    def wait_visible(self, locator, scope=None, timeout=8):
        if type(timeout) not in (int, float) or not 0 < timeout <= 30:
            raise ValueError('定位等待必须大于0且最多30秒')
        deadline = time.monotonic() + timeout
        failure = None
        remaining = timeout
        while remaining > 0:
            try: return self.require_visible(locator, scope)
            except AmbiguousTargetError:
                # 歧义只允许再观察一次；重复文案不能靠不断轮询或取第一项解决。
                time.sleep(min(0.2, max(0, deadline - time.monotonic())))
                return self.require_visible(locator, scope)
            except RuntimeError as error:
                failure = error
                remaining = deadline - time.monotonic()
                if remaining > 0: time.sleep(min(0.1, remaining))
                remaining = deadline - time.monotonic()
        raise failure

    def observe(self, locator, scope=None, timeout=8, present=True):
        """Business absence is data; malformed trees, disconnection and ambiguity remain errors."""
        if scope is not None and not isinstance(scope, dict):
            raise ValueError('observe 的 scope 需要定位对象或 null')
        if type(timeout) not in (int, float) or not math.isfinite(timeout) or not 0 < timeout <= 30 or type(present) is not bool:
            raise ValueError('业务观测等待必须大于0且最多30秒，present必须为布尔值')
        deadline = time.monotonic() + timeout
        while True:
            try:
                root = self.tree()
                # Missing scope is an execution problem, not a negative business result.
                if scope: self.require_visible(scope, root=root)
                node = self.require_visible(locator, scope, root)
                result = {'present': True, 'node': node}
            except MissingTargetError:
                if scope: self.require_visible(scope, root=root)
                result = {'present': False}
            remaining = deadline - time.monotonic()
            if result['present'] == present or remaining <= 0:
                self.record('business-observation', locator=locator, result=result)
                return result
            time.sleep(min(0.1, remaining))

    def reset_done(self):
        if not self.branch: raise RuntimeError('复位回执需要具名分支')
        self.reset_at = time.time()
        self.record('reset-done', branchId=self.branch['id'])

    def click(self, locator, scope=None):
        root = self.tree(); target = self.require_visible(locator, scope, root)
        self.click_node(root, target, locator, scope)

    def check_window(self, root, target=None, prerequisite=None):
        if target is not None:
            viewport, box = bounds(root), bounds(target)
            if not box or box[0]>=box[2] or box[1]>=box[3]:
                raise StartupBlockedError('OUT_OF_VIEW', '操作目标坐标无效')
            if not viewport or not box or not (viewport[0] <= (box[0]+box[2])/2 < viewport[2]
                                              and viewport[1] <= (box[1]+box[3])/2 < viewport[3]):
                raise StartupBlockedError('OUT_OF_VIEW', '操作目标中心不在可见窗口内')
            if not self.expected_bundle and self.action_kind(target):
                raise StartupBlockedError('SENSITIVE_ACTION', '操作目标缺少应用归属')
            if self.action_kind(target) and not prerequisite:
                raise StartupBlockedError('SENSITIVE_ACTION', '前置动作只能通过受控入口执行')
        if not self.expected_bundle:
            return
        # The dump can have an anonymous display root and several top-level windows.
        windows = [root] if root.get('attributes', {}).get('bundleName') else root.get('children', [])
        windows = [w for w in windows if w.get('attributes', {}).get('bundleName')]
        focused = [w for w in windows if w['attributes'].get('focused') in (True, 'true')]
        active = focused or [w for w in windows if w['attributes'].get('focused') not in (False, 'false')]
        if len(active) != 1:
            raise StartupBlockedError('FOREGROUND_MISMATCH', '无法确认唯一前台窗口')
        attrs = active[0]['attributes']
        owner_bundle = attrs['bundleName']
        permission = (prerequisite == 'permission' and
                      attrs.get('requestingBundleName') == self.expected_bundle and
                      owner_bundle in ('com.ohos.permissionmanager', 'com.huawei.permissionmanager'))
        if owner_bundle != self.expected_bundle and not permission:
            raise StartupBlockedError('FOREGROUND_MISMATCH', '前台应用不符或无法确认唯一窗口，已停止操作')
        window = active[0]
        if target is not None:
            attrs = target.get('attributes', {})
            owner = attrs.get('bundleName') or owner_bundle
            window_id = window['attributes'].get('hostWindowId')
            if (owner != owner_bundle or not any(node is target for node in nodes(window)) or
                    (window_id and attrs.get('hostWindowId') and window_id != attrs['hostWindowId'])):
                raise StartupBlockedError('WINDOW_MISMATCH', '目标不在被测应用的前台窗口，已停止操作')

    def click_node(self, root, target, locator, scope):
        self.check_window(root, target)
        box, viewport = bounds(target), bounds(root)
        # 由唯一实际布局节点算出比例位置；不是模型猜测的固定坐标。
        position = ((box[0] + box[2]) / 2 / viewport[2], (box[1] + box[3]) / 2 / viewport[3])
        self.record('click', locator=locator, scope=scope, bounds=box, position=position)
        self.driver.click(position)

    def verify_startup(self, preconditions, deadline):
        popups = preconditions.get('startupPopups')
        anchor, scope = preconditions['startAnchor'], preconditions.get('startScope')
        if not popups:
            self.wait_visible(anchor, scope)
            return
        deadline = min(deadline, time.monotonic() + 30)
        self.startup = {'phase': self.phase, 'ready': False, 'dismissed': []}
        prefix = self.branch['id'] if self.branch else 'case'
        folder = self.output / 'startup-evidence' / prefix
        folder.mkdir(parents=True, exist_ok=True)

        def save_layout(name, root):
            file = folder / f'{name}.json'
            write_json(file, root)
            return {'layoutTree': file.relative_to(self.output).as_posix(), 'layoutSha256': digest(file)}

        pending, seen, tree = None, set(), None
        code, reason = 'START_ANCHOR_TIMEOUT', '等待起始页超时'
        try:
            while time.monotonic() < deadline:
                tree = self.tree()
                try:
                    candidates = startup_candidates(tree, preconditions)
                    if pending and any(entry['id'] == pending['id'] for entry, _ in candidates):
                        code, reason = 'STARTUP_STATE_UNCHANGED', f"关闭后弹窗仍存在: {pending['id']}"
                    else:
                        if pending:
                            pending['after'] = save_layout(f"{pending['id']}-after", tree)
                            self.startup['dismissed'].append(pending)
                            del self.startup['attempt']
                            self.record('startup-popup-dismissed', **pending)
                            pending = None
                        code, reason, action = startup_frame(tree, preconditions, candidates)
                        if action:
                            entry, button = action
                            identity = entry['id']
                            if identity in seen:
                                raise StartupBlockedError('STARTUP_STATE_UNCHANGED', f'关闭后弹窗再次出现: {identity}')
                            pending = {'id': identity, 'before': save_layout(f'{identity}-before', tree)}
                            self.startup['attempt'] = pending
                            seen.add(identity)
                            self.click_node(tree, button, entry['button'], entry['container'])
                            code, reason = 'STARTUP_STATE_UNCHANGED', f'关闭后尚未确认弹窗消失: {identity}'
                        elif code == 'READY':
                            self.startup.update(ready=True, lastLayout=save_layout('ready', tree))
                            self.record('startup-ready', phase=self.phase)
                            return
                except AmbiguousTargetError as error:
                    raise StartupBlockedError('STARTUP_LOCATOR_AMBIGUOUS', str(error)) from error
                remaining = deadline - time.monotonic()
                if remaining > 0:
                    time.sleep(min(0.2, remaining))
            raise StartupBlockedError(code, reason)
        except Exception:
            if tree is not None:
                self.startup['lastLayout'] = save_layout('blocked', tree)
            raise

    def click_at(self, locator, x, y, scope=None):
        """Touch a measured target-relative point, including a narrow boundary band.

        x/y are ratios of the actual node bounds. This is never a raw screen tap.
        """
        if any(type(v) not in (int, float) or not math.isfinite(v) or not -0.25 <= v <= 1.25 for v in (x, y)):
            raise ValueError('边界触摸比例必须在-0.25到1.25之间')
        root = self.tree(); target = self.require_visible(locator, scope, root)
        box, viewport = bounds(target), bounds(root)
        self.check_window(root, target)
        px, py = round(box[0] + (box[2] - box[0]) * x), round(box[1] + (box[3] - box[1]) * y)
        if not viewport[0] <= px < viewport[2] or not viewport[1] <= py < viewport[3]:
            raise ValueError('边界触摸点越出当前视口')
        position = (px / viewport[2], py / viewport[3])
        self.driver.click(position)
        touch = dict(locator=locator, scope=scope, bounds=box, relative=[x, y], pixel=[px, py])
        self.boundary_touches.append(touch)
        self.record('click-at', **touch, position=position)

    def swipe(self, container, direction, distance=0.6, scope=None):
        """One bounded finger swipe inside an explicitly located container.

        A changed tree is an observation, not a business assertion or proof of scroll.
        """
        if direction not in ('up', 'down', 'left', 'right'):
            raise ValueError('滑动方向无效')
        if type(distance) not in (int, float) or not math.isfinite(distance) or not 0 < distance <= 0.8:
            raise ValueError('滑动距离比例必须大于0且不超过0.8')
        root = self.tree(); target = self.require_visible(container, scope, root)
        self.check_window(root, target, prerequisite='swipe')
        box, viewport = bounds(target), bounds(root)
        left, top, right, bottom = max(box[0], viewport[0]), max(box[1], viewport[1]), min(box[2], viewport[2]), min(box[3], viewport[3])
        vertical = direction in ('up', 'down')
        span = bottom - top if vertical else right - left
        screen_span = viewport[3] if vertical else viewport[2]
        length = span * distance
        sign = 1 if direction in ('up', 'left') else -1
        x, y = (left + right) / 2, (top + bottom) / 2
        if vertical: y += sign * length / 2
        else: x += sign * length / 2
        percent = length / screen_span * 100
        before = digest(self.output / '_query.json')
        self.driver.swipe(direction.upper(), distance=percent, start_point=(int(x), int(y)), swipe_time=0.4)
        self.tree(); changed = digest(self.output / '_query.json') != before
        self.record('swipe', container=container, direction=direction, distance=distance,
                    bounds=[left, top, right, bottom], startPoint=[int(x), int(y)], changed=changed)
        return {'changed': changed}

    def scroll_to(self, locator, container, direction='up', max_swipes=5, scope=None):
        if type(max_swipes) is not int or not 1 <= max_swipes <= 10:
            raise ValueError('滚动次数必须为1到10')
        for attempt in range(max_swipes + 1):
            try:
                return self.require_visible(locator, scope)
            except AmbiguousTargetError:
                raise
            except RuntimeError:
                if attempt == max_swipes: raise
                if not self.swipe(container, direction, scope=scope)['changed']:
                    raise RuntimeError('滚动后布局未变化且目标仍未确认，停止滚动')

    def repeat_click(self, locator, count=2, interval=0.05, scope=None):
        if not 2 <= count <= 5 or not 0 <= interval <= 1: raise ValueError('连续操作必须有界')
        root = self.tree(); target = self.require_visible(locator, scope, root)
        box, viewport = bounds(target), bounds(root)
        position = ((box[0] + box[2]) / 2 / viewport[2], (box[1] + box[3]) / 2 / viewport[3])
        started = time.monotonic()
        for i in range(count):
            if i:
                root = self.tree()
                target = self.require_visible(locator, scope, root)
                if bounds(target) != box or bounds(root) != viewport:
                    raise RuntimeError('连续点击期间目标位置变化')
            self.check_window(root, target)
            self.driver.click(position)
            if i + 1 < count: time.sleep(interval)
        self.record('repeat-click', locator=locator, scope=scope, bounds=box, count=count,
                    interval=interval, elapsed=time.monotonic() - started)

    def input(self, locator, text, scope=None):
        root = self.tree(); target = self.require_visible(locator, scope, root)
        box, viewport = bounds(target), bounds(root)
        position = ((box[0] + box[2]) / 2 / viewport[2], (box[1] + box[3]) / 2 / viewport[3])
        self.check_window(root, target)
        self.record('input', locator=locator, scope=scope, bounds=box)
        self.driver.input_text(position, text)

    def back(self):
        self.check_window(self.tree())
        from hypium import KeyCode
        self.driver.press_key(KeyCode.BACK); self.record('back')

    def wait(self, seconds):
        if not 0 <= seconds <= 30: raise ValueError('等待超出有界范围')
        time.sleep(seconds)

    def expected(self, assertion_id):
        assertion = next((a for a in self.case['assertions'] if a['id'] == assertion_id and a['kind'] == 'functional'), None)
        if assertion is None: raise ValueError('未知功能断言: ' + assertion_id)
        return assertion['beforeExpected' if self.phase == 'before' else 'afterExpected']

    def data_ready(self, actual):
        expected = self.branch['state'] if self.branch else self.case['preconditions']['state']
        if actual != expected: raise RuntimeError('前置数据复位未成立')
        if self.branch and self.branch.get('statePolicy', {}).get('kind') == 'STATEFUL' and self.reset_at is None:
            raise RuntimeError('缺少本分支复位完成回执')
        self.data_state = dict(actual=actual, expected=expected, verifiedAt=time.time())
        self.record('data-ready', **self.data_state)

    def route_step(self, step_id):
        if not self.branch or self.route_index >= len(self.branch['navigation']):
            raise RuntimeError('无有效分支导航')
        step = self.branch['navigation'][self.route_index]
        if step['id'] != step_id or self.data_state is None:
            raise RuntimeError('导航未按冻结顺序或未复位')
        action = step['action']
        details = dict(stepId=step_id, action=action, check='action', field='action')
        try:
            details['expectedAnchor'] = self.locator(step['phaseAnchor']) if step.get('phaseAnchor') else step['expectAnchor']
            scope = step.get('scope')
            if action in ('tap', 'input'):
                details['field'] = 'phaseLocator' if step.get('phaseLocator') else 'locator'
                locator = self.locator(step['phaseLocator']) if step.get('phaseLocator') else step.get('locator')
                details.update(locator=locator, scope=scope)
                self.wait_visible(locator, scope)
                if action == 'tap': self.click(locator, scope)
                else: self.input(locator, step['text'], scope)
            elif action == 'swipe':
                details.update(field='container', locator=step['container'], scope=scope)
                self.swipe(step['container'], step['direction'], step.get('distance', 0.6), scope)
            elif action == 'back': self.back()
            elif action == 'wait': self.wait(step.get('seconds', 0))
            elif action != 'launch': raise RuntimeError('未知冻结导航动作')
            details.update(check='anchor', field='phaseAnchor' if step.get('phaseAnchor') else 'expectAnchor')
            anchor = self.wait_visible(details['expectedAnchor'])
        except Exception as error:
            if isinstance(error, KeyError) and error.args and error.args[0] in ('text', 'direction', 'container', 'expectAnchor'):
                details['field'] = error.args[0]
            raise NavigationStepError(error, details) from error
        self.route_index += 1
        self.record('route-ready', branchId=self.branch['id'], stepId=step_id, anchor=anchor)

    def trigger_branch(self):
        if not self.branch or self.route_index != len(self.branch['navigation']):
            raise RuntimeError('导航未完成不能触发分支')
        self.boundary_touches.clear()
        execute_steps(self.action(self.branch['phaseTrigger']) if self.branch.get('phaseTrigger') else self.branch['trigger'], self, {})
        self.triggered_at = time.time()
        self.record('branch-triggered', branchId=self.branch['id'])

    def locator(self, name):
        return self.case['phaseLocators'][name][self.phase]

    def action(self, name):
        return self.case['phaseActions'][name][self.phase]

    def check(self, assertion_id, actual):
        expected = self.expected(assertion_id)
        if any(x['assertionId'] == assertion_id for x in self.observations): raise ValueError('功能断言重复执行')
        result = dict(assertionId=assertion_id, expected=expected, actual=actual,
                      status='PASS' if actual == expected else 'FAIL', time=time.time())
        if self.branch: result['branchId'] = self.branch['id']
        self.observations.append(result); self.record('assertion', **result)
        if actual != expected and not self.branch: raise AssertionError(f'{assertion_id}: {actual!r} != {expected!r}')

    def capture(self, capture_id):
        if capture_id not in {p['id'] for p in self.case['capturePoints']} or any(c['captureId'] == capture_id for c in self.captures):
            raise ValueError('采集点未声明或重复: ' + capture_id)
        capture = self.capture_state('captures', capture_id)
        self.captures.append(capture); self.record('capture', **capture)
        return capture

    def capture_state(self, directory, capture_id):
        folder = self.output / directory; folder.mkdir(exist_ok=True)
        shot, tree = folder / (capture_id + '.jpeg'), folder / (capture_id + '.json')
        if shot.exists() or tree.exists(): raise FileExistsError('采集文件已存在')
        self.driver.capture_screen(str(shot), in_pc=True)
        self.driver.UiTree.dump_to_file(str(tree))
        fmt = validate_image(shot)
        root = json.loads(tree.read_text(encoding='utf-8'))
        if not isinstance(root, dict): raise ValueError('布局树不是对象')
        if shot.suffix != '.' + fmt:
            renamed = shot.with_suffix('.' + fmt); shot.rename(renamed); shot = renamed
        capture = dict(captureId=capture_id, phase=self.phase, caseId=self.case['id'], runId=self.run_id,
                       attempt=self.attempt, screenshot=shot.relative_to(self.output).as_posix(), layoutTree=tree.relative_to(self.output).as_posix(),
                       screenshotSha256=digest(shot), layoutSha256=digest(tree), time=time.time())
        if self.branch: capture['branchId'] = self.branch['id']
        return capture


def run_case(program, script_hash, ops, package, branch_ids=None):
    started = time.time(); status, reason = 'EXECUTED', ''
    ops.expected_bundle = package['package']
    preconditions = ops.case['preconditions']
    deadline = time.monotonic() + ops.case.get('timeoutMs', 120000) / 1000
    stage, case_failure = 'launch', None
    if branch_ids is not None:
        known = {branch['id'] for branch in ops.case.get('branches', [])}
        if not isinstance(branch_ids, list) or not branch_ids or not set(branch_ids) <= known:
            raise ValueError('分支准入清单无效')
    try:
        ops.record('launch-start')
        ops.driver.wake_up_display()
        if program['schemaVersion'] != 2:
            ops.driver.stop_app(package['package']); ops.driver.start_app(package['package'], package['ability'])
            stage = 'start-anchor'
            ops.verify_startup(preconditions, deadline)
        saved = {}
        if program['schemaVersion'] == 2:
            blocked_preconditions = {}
            for declaration, branch_program in zip(ops.case['branches'], program['branches']):
                if branch_ids is not None and declaration['id'] not in branch_ids:
                    ops.branches.append(dict(id=declaration['id'], status='NOT_RUN', reason='本轮未准入或未选中'))
                    continue
                profile = json.dumps([declaration.get('state'), declaration.get('statePolicy'),
                                      branch_program['verify_preconditions']], sort_keys=True)
                if profile in blocked_preconditions:
                    ops.branches.append(dict(id=declaration['id'], status='NOT_RUN',
                                             reason='共用前置受阻，待状态变化后复验', dependency=blocked_preconditions[profile]))
                    continue
                ops.branch, ops.data_state, ops.route_index, ops.triggered_at = declaration, None, 0, None
                ops.reset_at = None
                ops.startup = None
                ops.boundary_touches.clear()
                branch_started = time.time()
                branch_status, branch_reason = 'EXECUTED', ''
                navigation_failure, branch_failure = None, None
                stage = 'launch'
                try:
                    ops.record('branch-start', branchId=declaration['id'])
                    ops.driver.stop_app(package['package']); ops.driver.start_app(package['package'], package['ability'])
                    stage = 'start-anchor'
                    ops.verify_startup(preconditions, deadline)
                    saved = {}
                    for stage in ('verify_preconditions', 'navigate', 'verify_target', 'scenarios'):
                        execute_steps(branch_program[stage], ops, saved)
                    required = {a['id'] for a in ops.case['assertions'] if a.get('branchId') == declaration['id'] and a['kind'] == 'functional'}
                    if not required <= {a['assertionId'] for a in ops.observations}: raise RuntimeError('分支功能断言不完整')
                    required_captures = {c['id'] for c in ops.case['capturePoints'] if c.get('branchId') == declaration['id']}
                    if not required_captures <= {c['captureId'] for c in ops.captures}: raise RuntimeError('分支采证不完整')
                except AssertionError as error:
                    branch_reason = str(error)
                except NavigationStepError as error:
                    branch_status, branch_reason = 'BLOCKED', str(error)
                    navigation_failure = error.details
                    branch_failure = failure_detail(stage, error)
                except Exception as error:
                    branch_status, branch_reason = 'BLOCKED', str(error)
                    branch_failure = failure_detail(stage, error)
                failure = {}
                if branch_status == 'BLOCKED':
                    if stage == 'verify_preconditions' and branch_failure['reasonCode'] == 'LOCATOR_NOT_FOUND':
                        blocked_preconditions[profile] = declaration['id']
                    failure['failureStage'] = stage
                    failure['failureDetail'] = branch_failure
                    if navigation_failure is not None:
                        failure['navigationFailure'] = navigation_failure
                    # The next branch restarts the app, so capture this screen before moving on.
                    if stage != 'launch' and branch_failure.get('reasonCode') not in ('FOREGROUND_MISMATCH', 'WINDOW_MISMATCH'):
                        try:
                            ops.record('diagnostic-start', branchId=declaration['id'])
                            failure['failureCapture'] = ops.capture_state('failure-evidence', declaration['id'])
                        except Exception as error:
                            ops.record('diagnostic-unavailable', branchId=declaration['id'], reason=str(error))
                ops.branches.append(dict(id=declaration['id'], status=branch_status, reason=branch_reason,
                                         dataState=ops.data_state, startedAt=branch_started, finishedAt=time.time(),
                                         routeSteps=ops.route_index, triggeredAt=ops.triggered_at, resetAt=ops.reset_at,
                                         **({'startup': ops.startup} if ops.startup is not None else {}),
                                         **({'boundaryTouches': ops.boundary_touches.copy()} if ops.boundary_touches else {}), **failure))
                ops.record('branch-end', **ops.branches[-1])
            # A blocked branch does not discard executed siblings; the auditor evaluates each binding.
        else:
            stage = 'verify_preconditions'
            execute_steps(program['verify_preconditions'], ops, saved)
            if ops.data_state is None: raise RuntimeError('缺少实际前置数据/复位观测')
            ops.record('preconditions-verified')
            for stage in ('navigate', 'verify_target', 'scenarios'): execute_steps(program[stage], ops, saved)
            required = {a['id'] for a in ops.case['assertions'] if a['kind'] == 'functional'}
            if required != {a['assertionId'] for a in ops.observations}: raise RuntimeError('未执行全部功能断言')
            if {c['id'] for c in ops.case['capturePoints']} != {c['captureId'] for c in ops.captures}:
                raise RuntimeError('未完成全部采集点')
    except AssertionError as error:
        status, reason = 'EXECUTED', str(error)
        if not any(o['status'] == 'FAIL' for o in ops.observations):
            status, case_failure = 'BLOCKED', failure_detail(stage, error)
    except Exception as error:
        status, reason = 'BLOCKED', f'{type(error).__name__}: {error}'
        case_failure = failure_detail(stage, error)
    finally:
        if reason:
            ops.record('failure', status=status, reason=reason)
            try:
                ops.driver.UiTree.dump_to_file(str(ops.output / 'diagnostic-layout.json'))
                ops.driver.capture_screen(str(ops.output / 'diagnostic.jpeg'), in_pc=True)
                validate_image(ops.output / 'diagnostic.jpeg')
            except Exception as error:
                ops.record('diagnostic-unavailable', reason=str(error))
        try: ops.driver.close()
        except Exception as error: reason += '; close: ' + str(error)
    return finish_case(ops, script_hash, started, status, reason, case_failure)


def finish_case(ops, script_hash, started, status, reason, failure=None):
    result = dict(schemaVersion=1, runId=ops.run_id, phase=ops.phase, caseId=ops.case['id'], attempt=ops.attempt,
                  status=status, reason=reason, startedAt=started, finishedAt=time.time(),
                  scriptSha256=script_hash, dataState=ops.data_state, observations=ops.observations, captures=ops.captures)
    if ops.case.get('branches'): result['branches'] = ops.branches
    elif ops.startup is not None: result['startup'] = ops.startup
    if failure: result['failureDetail'] = failure
    write_json(ops.output / 'result.json', result)
    return result
