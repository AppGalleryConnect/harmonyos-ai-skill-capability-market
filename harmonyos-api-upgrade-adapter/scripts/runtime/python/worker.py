"""进程入口；语法/待填项检查发生在连接设备之前。"""
import argparse
import importlib.metadata
import json
import sys
import tempfile
from pathlib import Path

# Isolated mode ignores the run directory and PYTHONPATH. Load our installed siblings.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from case_data import branch_trigger_size, load_case, resolve_value
from runtime import Operations, run_case, validate_image, configure_hdc, visible_node, inspect_startup, observe_startup_layouts

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, 'reconfigure'): stream.reconfigure(encoding='utf-8')
parser = argparse.ArgumentParser()
parser.add_argument('command', choices=['check', 'check-triggers', 'run', 'image', 'environment', 'probe',
                                       'check-state', 'observe-before', 'target-layouts', 'check-startup'])
parser.add_argument('file', nargs='?')
parser.add_argument('sha256', nargs='?')
parser.add_argument('plan', nargs='?')
parser.add_argument('case_id', nargs='?')
parser.add_argument('--cases-file')
parser.add_argument('--hdc', default='hdc')
args = parser.parse_args()
if args.command == 'check':
    plan = json.loads(Path(args.plan).read_text(encoding='utf-8'))
    case = next(case for case in plan['cases']['cases'] if case['id'] == args.case_id)
    load_case(args.file, case, args.sha256)
elif args.command == 'check-triggers':
    errors = []
    for case in json.loads(Path(args.file).read_text(encoding='utf-8')):
        for branch in case['branches']:
            try:
                branch_trigger_size(case, branch)
            except ValueError as error:
                errors.append(str(error))
    if errors:
        sys.exit('\n'.join(errors))
elif args.command == 'check-startup':
    inputs = json.loads(Path(args.file).read_text(encoding='utf-8'))
    print(json.dumps(inspect_startup(inputs['layout'], inputs['cases'])))
elif args.command == 'target-layouts':
    # Check the locator against the layout captured at the corresponding execution stage.
    index = Path(args.file)
    entries = json.loads(index.read_text(encoding='utf-8'))
    registry = json.loads(Path(args.cases_file).read_text(encoding='utf-8'))
    cases = registry['cases']
    if not isinstance(entries, list) or not entries:
        raise ValueError('target-layouts 需要非空的采集点列表')
    scope_positions = {'click': 1, 'click_at': 3, 'input': 2, 'repeat_click': 3, 'swipe': 3}
    for entry in entries:
        case_id, branch_id, phase = entry['caseId'], entry.get('branchId'), entry['phase']
        check = entry.get('check')
        step_id = entry.get('routeStep')
        where = ('preconditions.startAnchor' if check == 'start-anchor' else
                 f'assertions.{entry.get("assertionId")}' if check == 'assertion' else
                 f'navigation.{step_id}.{check}' if 'routeStep' in entry else
                 f'trigger[{entry.get("actionIndex", 0)}]')
        location = '/'.join(str(part) for part in (case_id, branch_id, phase, where) if part is not None)
        try:
            if phase not in ('before', 'after'):
                raise ValueError('阶段需要 before 或 after')
            case = next(c for c in cases if c['id'] == case_id)
            scope = None
            field = []
            if check == 'start-anchor':
                if any(field in entry for field in ('branchId', 'routeStep', 'actionIndex')):
                    raise ValueError('起始锚点按用例检查，只需 caseId、phase、check 和 layout')
                selector = case['preconditions']['startAnchor']
                scope = case['preconditions'].get('startScope')
            elif check == 'assertion':
                if not entry.get('assertionId') or 'routeStep' in entry or 'actionIndex' in entry:
                    raise ValueError('断言布局需要 assertionId 和实际分支')
                target = next((item for item in registry.get('assertionLayouts', [])
                               if item['caseId'] == case_id and item.get('branchId') == branch_id
                               and item['assertionId'] == entry['assertionId']), {})
                operands = target.get('layout', {}).get(phase)
                if not operands:
                    raise ValueError('断言布局须引用该阶段可静态解析的唯一节点读取')
                selector, scope, field = operands['locator'], operands['scope'], operands['field']
            else:
                if branch_id is None:
                    raise ValueError('导航或触发布局需要 branchId')
                branch = next(b for b in case['branches'] if b['id'] == branch_id)
                if 'routeStep' in entry:
                    if 'actionIndex' in entry or check not in ('anchor', 'target'):
                        raise ValueError('导航布局须选择 check=anchor 或 target')
                    step = next(s for s in branch['navigation'] if s['id'] == step_id)
                    if check == 'anchor':
                        selector = case['phaseLocators'][step['phaseAnchor']][phase] if step.get('phaseAnchor') else step['expectAnchor']
                    elif step['action'] == 'swipe':
                        selector, scope = step['container'], step.get('scope')
                    elif step['action'] in ('tap', 'input'):
                        selector = case['phaseLocators'][step['phaseLocator']][phase] if step.get('phaseLocator') else step['locator']
                        scope = step.get('scope')
                    else:
                        raise ValueError('该导航动作没有操作目标，请核对完成锚点')
                else:
                    if 'check' in entry:
                        raise ValueError('导航布局缺少 routeStep')
                    actions = case['phaseActions'][branch['phaseTrigger']][phase] if branch.get('phaseTrigger') else branch['trigger']
                    pos = entry.get('actionIndex', 0)
                    if type(pos) is not int or not 0 <= pos < len(actions):
                        raise ValueError('actionIndex 超出冻结动作范围')
                    action = actions[pos]
                    scope_index = scope_positions.get(action['op'])
                    if scope_index is None:
                        raise ValueError('该触发动作没有可核对的定位目标')
                    operands = action['args']
                    selector = operands[0]
                    scope = operands[scope_index] if len(operands) > scope_index else None
            root = json.loads((index.parent / entry['layout']).read_text(encoding='utf-8'))
            node = visible_node(root, selector, scope)
            if field:
                resolve_value({'$ref': ['node', *field]}, {'node': node})
        except (KeyError, IndexError, StopIteration, RuntimeError, ValueError, OSError) as error:
            raise ValueError(f'{location} 定位检查失败: {error}') from error
    print(json.dumps({'checked': len(entries)}))
elif args.command == 'image':
    validate_image(args.file)
elif args.command in ('environment', 'probe'):
    # xdevice device discovery logs would corrupt the JSON response on stdout.
    sys.log_mode = 'no_console'
    selected_hdc = configure_hdc(args.hdc) if args.command == 'probe' else None
    from hypium import UiDriver
    from hypium.uidriver.device_connector import connect_device
    import PIL
    if importlib.metadata.version('hypium') != '6.1.0.210': raise RuntimeError('需要hypium==6.1.0.210')
    if sys.version_info < (3, 12): raise RuntimeError('需要Python 3.12或更高版本')
    environment = {'python': sys.version, 'hypium': importlib.metadata.version('hypium'), 'pillow': PIL.__version__,
                   'connection': 'connect_device(hdc, device_sn) + UiDriver(device)'}
    if args.command == 'probe':
        device = connect_device('hdc', device_sn=args.file)
        if device is None: raise RuntimeError('指定设备连接失败')
        driver = UiDriver(device)
        try:
            for method in ('click', 'input_text', 'swipe', 'capture_screen', 'start_app', 'stop_app', 'wake_up_display', 'close'):
                if not callable(getattr(driver, method, None)): raise RuntimeError('Driver缺少接口: ' + method)
            with tempfile.TemporaryDirectory(prefix='api-runtime-probe-') as folder:
                tree, shot = Path(folder) / 'tree.json', Path(folder) / 'screen.jpeg'
                driver.UiTree.dump_to_file(str(tree))
                if not isinstance(json.loads(tree.read_text(encoding='utf-8')), dict): raise RuntimeError('布局树不是对象')
                driver.capture_screen(str(shot), in_pc=True)
                environment['captureFormat'] = validate_image(shot)
            environment['serial'] = args.file
            environment['hdc'] = selected_hdc
        finally:
            driver.close()
    print(json.dumps(environment))
elif args.command == 'check-state':
    request = json.loads(Path(args.file).read_text(encoding='utf-8'))
    configure_hdc(request['hdc'])
    from hypium import UiDriver
    from hypium.uidriver.device_connector import connect_device
    driver = UiDriver(connect_device('hdc', device_sn=request['serial']))
    try:
        with tempfile.TemporaryDirectory() as folder:
            ops = Operations(driver, folder, {}, 'after', '', 0)
            ops.expected_bundle = request['bundle']
            root = ops.read_tree()
            ops.check_window(root, visible_node(root, request['anchor']))
    finally:
        driver.close()
    print('STATE_CONFIRMED')
elif args.command == 'observe-before':
    request = json.loads(Path(args.file).read_text(encoding='utf-8'))
    configure_hdc(request['hdc'])
    sys.log_mode = 'no_console'
    from hypium import UiDriver
    from hypium.uidriver.device_connector import connect_device
    device = connect_device('hdc', device_sn=request['device']['serial'])
    if device is None: raise RuntimeError('指定设备连接失败')
    driver = UiDriver(device)
    output = Path(request['output'])
    try:
        driver.wake_up_display()
        driver.stop_app(request['package']['package'])
        driver.start_app(request['package']['package'], request['package']['ability'])
        observe_startup_layouts(driver, output)
        driver.capture_screen(str(output / 'screen.jpeg'), in_pc=True)
        validate_image(output / 'screen.jpeg')
    finally:
        driver.close()
else:
    print(json.dumps({'runtimeProgress': 'worker-start'}), flush=True)
    request = json.loads(Path(args.file).read_text(encoding='utf-8'))
    script_hash = request['scriptSha256']
    program = load_case(request['script'], request['case'], script_hash)
    selected_hdc = configure_hdc(request['hdc'])
    from hypium import UiDriver
    if importlib.metadata.version('hypium') != '6.1.0.210': raise RuntimeError('Hypium版本不匹配')
    from hypium.uidriver.device_connector import connect_device
    device = connect_device('hdc', device_sn=request['device']['serial'])
    if device is None: raise RuntimeError('指定设备连接失败')
    driver = UiDriver(device)
    ops = Operations(driver, request['output'], request['case'], request['phase'], request['runId'], request['attempt'])
    result = run_case(program, script_hash, ops, request['package'], request.get('branchIds'))
    print(json.dumps({'status': result['status'], 'reason': result['reason']}, ensure_ascii=False))
    sys.exit(0 if result['status'] == 'EXECUTED' else 2)
