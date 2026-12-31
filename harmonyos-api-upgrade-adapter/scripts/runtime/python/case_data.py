"""Parse and execute bounded device instructions from JSON."""
import hashlib
import json
import math
import re
from pathlib import Path


STAGES = ('verify_preconditions', 'navigate', 'verify_target', 'scenarios')
MAX_CASE_BYTES = 256 * 1024
MAX_STEPS = 256
RESULT_NAME = re.compile(r'[A-Za-z][A-Za-z0-9_-]{0,63}')

# Minimum and maximum positional arguments, and whether a result can be saved.
OPERATIONS = {
    'observe': (1, 4, True), 'reset_done': (0, 0, False),
    'tree': (0, 0, True), 'require_visible': (1, 2, True), 'wait_visible': (1, 3, True),
    'require_text': (2, 3, False),
    'click': (1, 2, False), 'repeat_click': (1, 4, False), 'input': (2, 3, False),
    'click_at': (3, 4, False), 'swipe': (2, 4, True), 'scroll_to': (2, 5, True),
    'back': (0, 0, False), 'wait': (1, 1, False),
    'locator': (1, 1, True), 'action': (1, 1, True),
    'data_ready': (1, 1, False), 'check': (2, 2, False), 'capture': (1, 1, False),
    'route_step': (1, 1, False), 'trigger_branch': (0, 0, False),
}


def object_fields(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('JSON字段重复: ' + key)
        result[key] = value
    return result


def finite_number(text):
    value = float(text)
    if not math.isfinite(value):
        raise ValueError('用例JSON不能包含非有限数值')
    return value


def validate_value(value, saved, depth=0):
    if depth > 16:
        raise ValueError('操作参数嵌套过深')
    if isinstance(value, dict):
        if '$ref' in value:
            ref = value['$ref']
            if (set(value) != {'$ref'} or not isinstance(ref, list) or not 1 <= len(ref) <= 16
                or not isinstance(ref[0], str) or ref[0] not in saved
                or any(not isinstance(key, str) and (type(key) is not int or key < 0) for key in ref[1:])):
                raise ValueError('引用必须指向已保存结果的字段或数组下标')
            return
        for child in value.values():
            validate_value(child, saved, depth + 1)
    elif isinstance(value, list):
        for child in value:
            validate_value(child, saved, depth + 1)


def parse_case(source, case, branch_program=False):
    program = json.loads(source, object_pairs_hook=object_fields, parse_float=finite_number, parse_constant=finite_number)
    if isinstance(program, dict) and program.get('schemaVersion') == 2:
        return parse_branches(program, case)
    if case.get('branches'):
        raise ValueError('具名分支用例必须使用版本2操作清单')
    if (not isinstance(program, dict) or set(program) != {'schemaVersion', *STAGES}
        or type(program['schemaVersion']) is not int or program['schemaVersion'] != 1):
        raise ValueError('用例必须为版本1的四段JSON操作清单')
    saved, checks, captures, observed = set(), set(), set(), set()
    expected_checks = {item['id'] for item in case['assertions'] if item['kind'] == 'functional'}
    expected_captures = {item['id'] for item in case['capturePoints']}
    total, data_ready = 0, 0
    for stage in STAGES:
        steps = program[stage]
        if not isinstance(steps, list) or (stage != 'navigate' and not steps):
            raise ValueError('用例缺少操作: ' + stage)
        total += len(steps)
        if total > MAX_STEPS:
            raise ValueError('用例操作数量超限')
        for step in steps:
            if not isinstance(step, dict) or not set(step) <= {'op', 'args', 'save'}:
                raise ValueError('操作字段只允许op、args、save')
            op, args = step.get('op'), step.get('args', [])
            if not isinstance(op, str) or op not in OPERATIONS:
                raise ValueError('未知设备操作')
            if op in ('route_step', 'trigger_branch') and not branch_program:
                raise ValueError('分支操作只能在版本2清单执行')
            low, high, can_save = OPERATIONS[op]
            if not isinstance(args, list) or not low <= len(args) <= high:
                raise ValueError('操作参数数量错误: ' + op)
            validate_value(args, saved)
            if op == 'observe' and len(args) > 1 and args[1] is not None and not isinstance(args[1], dict):
                raise ValueError('observe 的第二个参数是定位范围；检查消失使用 [locator, null, timeout, false]')
            if op == 'require_text' and (stage != 'verify_target' or not isinstance(args[1], str)):
                raise ValueError('require_text 在 verify_target 阶段核对冻结的初始文本')
            if op in ('check', 'capture'):
                used, expected = (checks, expected_checks) if op == 'check' else (captures, expected_captures)
                if not isinstance(args[0], str) or args[0] not in expected or args[0] in used:
                    raise ValueError('断言或采集点未声明或重复: ' + op)
                used.add(args[0])
            if op in ('locator', 'action'):
                declarations = case.get('phaseLocators' if op == 'locator' else 'phaseActions', {})
                if not isinstance(args[0], str) or args[0] not in declarations:
                    raise ValueError('缺少冻结的阶段声明: ' + op)
            if op == 'data_ready':
                if stage != 'verify_preconditions' or data_ready:
                    raise ValueError('仅在前置阶段核对一次复位状态')
                if (case['preconditions']['state'] or args[0] != {}) and not contains_observation(args[0], observed):
                    raise ValueError('复位实际值必须来自设备观测，不能填写状态常量')
                data_ready += 1
            if op == 'check' and not contains_observation(args[1], observed):
                raise ValueError('功能实际值必须来自设备观测，不能填写预期常量')
            if op in ('click', 'click_at', 'input', 'repeat_click', 'swipe', 'back', 'reset_done', 'trigger_branch'):
                observed.clear()
            if 'save' in step:
                name = step['save']
                if not can_save or not isinstance(name, str) or not RESULT_NAME.fullmatch(name) or name in saved:
                    raise ValueError('结果保存名非法或重复: ' + op)
                saved.add(name)
                if op in ('tree', 'observe', 'require_visible', 'wait_visible', 'scroll_to'):
                    observed.add(name)
    if not data_ready or checks != expected_checks or captures != expected_captures:
        raise ValueError('用例缺少前置数据核对、功能断言或采集点')
    return program


def contains_observation(value, observed):
    if isinstance(value, dict):
        if '$ref' in value:
            return value['$ref'][0] in observed
        return bool(value) and all(contains_observation(v, observed) for v in value.values())
    return isinstance(value, list) and bool(value) and all(contains_observation(v, observed) for v in value)


def branch_trigger_size(case, declaration):
    triggers = {'trigger': declaration.get('trigger')}
    if declaration.get('phaseTrigger'):
        name = declaration['phaseTrigger']
        phase = case.get('phaseActions', {}).get(name, {})
        triggers = {f'phaseActions.{name}.{stage}': phase.get(stage) for stage in ('before', 'after')}
    where = f"{case['id']}/{declaration['id']}"
    for field, trigger in triggers.items():
        if not isinstance(trigger, list) or not trigger:
            raise ValueError(f'{where}/{field} 缺少冻结分支触发动作')
        for index, step in enumerate(trigger):
            location = f'{where}/{field}[{index}]'
            op = step.get('op') if isinstance(step, dict) else None
            if op not in ('click', 'click_at', 'input', 'repeat_click', 'swipe', 'back', 'wait') or set(step) - {'op', 'args'}:
                raise ValueError(f'{location} 分支触发动作无效: {op}')
            low, high, _ = OPERATIONS[op]
            args = step.get('args', [])
            if not isinstance(args, list) or not low <= len(args) <= high:
                raise ValueError(f'{location} 分支触发参数无效: {op}')
            try:
                validate_value(args, set())
            except ValueError as error:
                raise ValueError(f'{location} {error}') from error
    return max(map(len, triggers.values()))


def parse_branches(program, case):
    declarations = case.get('branches', [])
    if (type(program['schemaVersion']) is not int or set(program) != {'schemaVersion', 'branches'} or not declarations or not isinstance(program['branches'], list)
        or [b.get('id') for b in program['branches']] != [b['id'] for b in declarations]):
        raise ValueError('分支清单与冻结计划不一致')
    total = 0
    for declaration, branch in zip(declarations, program['branches']):
        if set(branch) != {'id', *STAGES}:
            raise ValueError('分支必须具有四段操作')
        subset = {**case, 'preconditions': {**case['preconditions'], 'state': declaration['state']},
                  'assertions': [a for a in case['assertions'] if a.get('branchId') == declaration['id']],
                  'capturePoints': [c for c in case['capturePoints'] if c.get('branchId') == declaration['id']]}
        subset.pop('branches', None)
        # Reuse bounded JSON, reference, assertion and capture validation.
        parse_case(json.dumps({'schemaVersion': 1, **{s: branch[s] for s in STAGES}}), subset, branch_program=True)
        observed, ready, triggered, reset = set(), False, False, False
        navigation = []
        overviews = {c['id'] for c in subset['capturePoints'] if c.get('region') == 'overview'}
        targets = {c['id'] for c in subset['capturePoints'] if c.get('region') == 'target'}
        captured = set()
        for stage in STAGES:
            for step in branch[stage]:
                total += 1
                op, args = step['op'], step.get('args', [])
                if op == 'route_step':
                    if stage != 'navigate' or not ready:
                        raise ValueError('导航必须在本分支复位之后')
                    navigation.append(args[0])
                elif stage == 'navigate':
                    raise ValueError('分支导航只能执行冻结route_step')
                if op == 'reset_done':
                    if stage != 'verify_preconditions' or reset or ready:
                        raise ValueError('复位完成回执只能在状态核对之前出现一次')
                    reset = True
                    observed.clear()
                if reset and not ready and op not in ('reset_done', 'data_ready', 'tree', 'observe', 'require_visible', 'wait_visible', 'locator', 'action'):
                    raise ValueError('复位后先核对状态，再执行后续动作')
                if op == 'data_ready':
                    if declaration.get('statePolicy', {}).get('kind') == 'STATEFUL' and not reset:
                        raise ValueError('有状态分支必须先完成复位')
                    if declaration['state'] and not contains_observation(args[0], observed):
                        raise ValueError('分支复位实际值必须来自设备观测')
                    ready = True
                if op == 'check' and (not triggered or not contains_observation(args[1], observed)):
                    raise ValueError('功能断言必须在触发后使用设备观测')
                if op == 'trigger_branch':
                    if stage != 'scenarios' or triggered or not overviews <= captured:
                        raise ValueError('触发必须位于首屏采证之后且仅执行一次')
                    triggered = True
                    observed.clear()  # A pre-trigger value cannot prove a post-trigger result.
                if op == 'capture':
                    if stage != 'scenarios' or args[0] in overviews and triggered or args[0] not in overviews and not triggered:
                        raise ValueError('分支首屏/目标采证顺序错误')
                    captured.add(args[0])
                if stage == 'verify_target' and op not in ('tree', 'observe', 'require_visible', 'require_text', 'wait_visible', 'locator', 'action'):
                    raise ValueError('目标核验阶段不得触发或采证')
                if (stage == 'scenarios' and declaration.get('captureMode') == 'static'
                    and op in ('click', 'click_at', 'input', 'repeat_click', 'swipe', 'back', 'scroll_to', 'wait')):
                    raise ValueError('静态首屏采证不能改变页面状态')
                if stage == 'scenarios' and not triggered and op not in ('tree', 'observe', 'require_visible', 'wait_visible', 'locator', 'action', 'capture'):
                    raise ValueError('触发动作必须由trigger_branch执行')
                if op in ('tree', 'observe', 'require_visible', 'wait_visible', 'scroll_to') and 'save' in step:
                    observed.add(step['save'])
        if navigation != [s['id'] for s in declaration['navigation']] or not triggered:
            raise ValueError('分支遗漏导航步骤或触发动作')
        total += branch_trigger_size(case, declaration)
    if total > MAX_STEPS:
        raise ValueError('用例操作数量超限')
    return program


def load_case(file, case, expected_hash):
    with Path(file).open('rb') as stream:
        source = stream.read(MAX_CASE_BYTES + 1)
    if len(source) > MAX_CASE_BYTES:
        raise ValueError('用例文件超过256 KiB')
    if hashlib.sha256(source).hexdigest() != expected_hash:
        raise ValueError('冻结用例内容发生变化')
    return parse_case(source.decode('utf-8'), case)


def resolve_value(value, saved):
    if isinstance(value, dict):
        if '$ref' in value:
            name, *keys = value['$ref']
            result = saved[name]
            for key in keys:
                if isinstance(result, dict) and isinstance(key, str) and key in result:
                    result = result[key]
                elif isinstance(result, list) and type(key) is int and key < len(result):
                    result = result[key]
                else:
                    raise ValueError('找不到已保存结果中的字段: ' + str(key))
            return result
        return {key: resolve_value(child, saved) for key, child in value.items()}
    if isinstance(value, list):
        return [resolve_value(child, saved) for child in value]
    return value


def execute_steps(steps, ops, saved):
    handlers = {name: getattr(ops, name) for name in OPERATIONS}
    for step in steps:
        args = resolve_value(step.get('args', []), saved)
        result = handlers[step['op']](*args)
        if 'save' in step:
            saved[step['save']] = result
