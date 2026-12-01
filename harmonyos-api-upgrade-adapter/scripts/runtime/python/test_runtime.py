import hashlib
import os
import shutil
import json
import tempfile
import struct
import unittest
import zlib
import runpy
import sys
import types
from pathlib import Path
from unittest.mock import patch

from case_data import load_case, parse_case
from runtime import Operations, validate_image, run_case, AmbiguousTargetError, configure_hdc

def chunk(kind, data): return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
PNG = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 1, 1, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(b'\x00\x00\x00\x00\xff')) + chunk(b'IEND', b'')

class Tree:
    def dump_to_file(self, file):
        Path(file).write_text(json.dumps(self.root), encoding='utf-8')
    root = {'attributes': {'bounds': '[0,0][100,200]'}, 'children': [
        {'attributes': {'text': '确定', 'type': 'Button', 'bounds': '[10,10][60,50]'}},
        {'attributes': {'text': '确定', 'type': 'Button', 'bounds': '[10,210][60,250]'}},
    ]}

class Driver:
    UiTree = Tree()
    def capture_screen(self, path, in_pc=True): Path(path).write_bytes(PNG)
    def stop_app(self, package): pass
    def start_app(self, package, ability): pass
    def close(self): self.closed = True
    def wake_up_display(self): pass
    def click(self, position): self.last_click = position
    def input_text(self, position, text): pass
    def swipe(self, direction, **kwargs): self.last_swipe = (direction, kwargs)

class RuntimeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.case = {'id': 'C1', 'preconditions': {'startAnchor': {'text': '确定'}, 'state': {'button': '确定'}},
                     'phaseLocators': {'confirm': {'before': {'text': '确定'}, 'after': {'type': 'Button'}}},
                     'assertions': [{'id': 'A1', 'kind': 'functional', 'beforeExpected': '确定', 'afterExpected': '确定'}],
                     'capturePoints': [{'id': 'P1', 'assertionIds': ['A1']}]}
        self.ops = Operations(Driver(), self.temp.name, self.case, 'before', 'R1', 1)

    def program(self):
        text = {'$ref': ['confirm', 'attributes', 'text']}
        return {
            'schemaVersion': 1,
            'verify_preconditions': [
                {'op': 'locator', 'args': ['confirm'], 'save': 'selector'},
                {'op': 'require_visible', 'args': [{'$ref': ['selector']}], 'save': 'confirm'},
                {'op': 'data_ready', 'args': [{'button': text}]},
            ],
            'navigate': [],
            'verify_target': [{'op': 'require_visible', 'args': [{'$ref': ['selector']}]}],
            'scenarios': [{'op': 'check', 'args': ['A1', text]}, {'op': 'capture', 'args': ['P1']}],
        }

    def test_unique_visible_target_and_scope(self):
        self.assertEqual(self.ops.require_visible({'text': '确定'})['attributes']['type'], 'Button')
        root = {'attributes': {'bounds': '[0,0][100,200]'}, 'children': [Tree.root['children'][0]] * 2}
        self.assertRaises(RuntimeError, self.ops.require_visible, {'text': '确定'}, root=root)

    def test_ambiguous_wait_observes_once_more_then_blocks_without_polling(self):
        with patch.object(self.ops, 'require_visible', side_effect=AmbiguousTargetError('目标重复')) as locate:
            with self.assertRaises(AmbiguousTargetError):
                self.ops.wait_visible({'text': '确定'}, timeout=8)
            self.assertEqual(locate.call_count, 2)

    def test_assertion_failure_is_observed_not_a_pass(self):
        self.assertRaises(AssertionError, self.ops.check, 'A1', 'wrong')
        self.assertEqual(self.ops.observations[0]['status'], 'FAIL')
        self.assertRaises(ValueError, self.ops.check, 'unknown', 'x')

    def test_capture_is_explicit_unique_and_rejects_truncation(self):
        # 使用生产校验器检查完整PNG，不能只看文件存在。
        image = Path(self.temp.name) / 'bad.png'; image.write_bytes(PNG[:45])
        self.assertRaises(ValueError, validate_image, image)
        self.ops.capture('P1')
        self.assertRaises(ValueError, self.ops.capture, 'P1')
        self.assertRaises(ValueError, self.ops.capture, 'undeclared')
        self.assertEqual(self.ops.captures[0]['captureId'], 'P1')

    def test_unfilled_or_unknown_actions_and_forward_references_are_refused(self):
        for steps in ([], [{'op': 'driver'}], [{'op': '__class__'}],
                      [{'op': 'check', 'args': ['A1', {'$ref': ['unknown']}]}],
                      [{'op': 'check', 'args': ['A1', 'wrong']}]):
            with self.subTest(steps=steps), self.assertRaises(ValueError):
                parse_case(json.dumps({**self.program(), 'scenarios': steps}), self.case)

    def test_old_python_cannot_access_host_builtins(self):
        source = """
def verify_preconditions(ops, marker=__builtins__["open"]("marker")):
    ops.data_ready({})
def navigate(ops):
    pass
def verify_target(ops):
    ops.tree()
def scenarios(ops):
    ops.tree()
"""
        with self.assertRaises(ValueError):
            parse_case(source, self.case)

    def test_legacy_state_and_function_values_cannot_be_self_declared(self):
        for actual in ('CLEARED_NOT_LOGIN', {'button': '确定'}):
            program = self.program()
            program['verify_preconditions'][-1]['args'] = [actual]
            with self.subTest(actual=actual), self.assertRaisesRegex(ValueError, '设备观测'):
                parse_case(json.dumps(program), self.case)
        for actual in ('确定', {'$ref': ['selector', 'text']}):
            program = self.program(); program['scenarios'][0]['args'][1] = actual
            with self.subTest(actual=actual), self.assertRaisesRegex(ValueError, '设备观测'):
                parse_case(json.dumps(program), self.case)
        program = self.program()
        program['scenarios'].insert(0, {'op': 'click', 'args': [{'text': '确定'}]})
        with self.assertRaisesRegex(ValueError, '设备观测'):
            parse_case(json.dumps(program), self.case)
        program['scenarios'].insert(1, {'op': 'require_visible', 'args': [{'text': '确定'}], 'save': 'after'})
        program['scenarios'][2]['args'][1] = {'$ref': ['after', 'attributes', 'text']}
        self.assertIsNotNone(parse_case(json.dumps(program), self.case))

    def test_invalid_wait_is_refused_before_querying_driver(self):
        for value in (float('nan'), float('inf'), 0, -1, 31, True):
            with self.subTest(value=value), patch.object(self.ops, 'require_visible', return_value={}) as locate:
                with self.assertRaises(ValueError):
                    self.ops.wait_visible({'text': '确定'}, timeout=value)
                locate.assert_not_called()

    def test_wait_ends_at_deadline_and_keeps_locator_error(self):
        now = [0.0]
        def sleep(duration): now[0] += duration
        with patch('runtime.time.monotonic', side_effect=lambda: now[0]), patch('runtime.time.sleep', side_effect=sleep):
            with patch.object(self.ops, 'require_visible', side_effect=RuntimeError('目标重复')) as locate:
                with self.assertRaisesRegex(RuntimeError, '目标重复'):
                    self.ops.wait_visible({'text': '确定'}, timeout=0.15)
                self.assertEqual(locate.call_count, 2)
        self.assertEqual(now[0], 0.15)

    def test_illegal_png_depth_is_not_valid_evidence(self):
        bad = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 1, 1, 3, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(b'\x00\x00')) + chunk(b'IEND', b'')
        file = Path(self.temp.name) / 'bad-depth.png'; file.write_bytes(bad)
        self.assertRaises(ValueError, validate_image, file)

    def test_capture_names_cannot_overwrite_worker_metadata(self):
        self.case['capturePoints'] += [{'id': 'result', 'assertionIds': ['A1']}, {'id': 'request', 'assertionIds': ['A1']}]
        original = Path(self.temp.name) / 'request.json'; original.write_text('{"request":true}')
        self.ops.capture('result'); self.ops.capture('request')
        self.assertEqual(json.loads(original.read_text()), {'request': True})
        self.assertTrue(all(c['layoutTree'].startswith('captures/') for c in self.ops.captures))

    def test_failure_capture_stays_outside_acceptance_evidence(self):
        self.ops.branch = {'id': 'B1'}
        diagnostic = self.ops.capture_state('failure-evidence', 'B1')
        self.assertEqual((diagnostic['branchId'], diagnostic['phase']), ('B1', 'before'))
        self.assertTrue((Path(self.temp.name) / diagnostic['screenshot']).is_file())
        self.assertTrue((Path(self.temp.name) / diagnostic['layoutTree']).is_file())
        self.assertEqual(self.ops.captures, [])

    def test_case_records_real_driver_values_and_capture(self):
        source = json.dumps(self.program()).encode('utf-8')
        script = Path(self.temp.name) / 'case.json'; script.write_bytes(source)
        script_hash = hashlib.sha256(source).hexdigest()
        with self.assertRaisesRegex(ValueError, '冻结用例内容'):
            load_case(script, self.case, 'incorrect')
        program = load_case(script, self.case, script_hash)
        result = run_case(program, script_hash, self.ops, {'package': 'pkg', 'ability': 'Ability'})
        self.assertEqual(result['status'], 'EXECUTED')
        self.assertEqual(result['observations'][0]['actual'], '确定')
        self.assertEqual(result['dataState']['actual'], {'button': '确定'})
        self.assertEqual(result['captures'][0]['captureId'], 'P1')
        self.assertEqual(result['scriptSha256'], script_hash)
        self.assertTrue(self.ops.driver.closed)

    def test_boundary_touch_uses_measured_node_and_rejects_offscreen_or_nonfinite(self):
        self.ops.click_at({'text': '确定'}, 0.5, -0.1)
        self.assertEqual(self.ops.driver.last_click, (0.35, 0.03))
        for x, y in ((float('nan'), 0), (True, 0), (2, 0)):
            with self.subTest(x=x, y=y):
                with self.assertRaises(ValueError): self.ops.click_at({'text': '确定'}, x, y)
        with patch.object(self.ops, 'require_visible', return_value={'attributes': {'bounds': '[0,0][10,10]'}}):
            with self.assertRaises(ValueError): self.ops.click_at({'text': '确定'}, -0.1, 0)

    def test_swipe_is_bounded_and_scroll_stops_when_tree_does_not_change(self):
        observed = self.ops.swipe({'text': '确定'}, 'up', 0.5)
        self.assertFalse(observed['changed'])
        self.assertEqual(self.ops.driver.last_swipe[0], 'UP')
        self.assertEqual(self.ops.driver.last_swipe[1]['distance'], 10)
        with self.assertRaisesRegex(RuntimeError, '布局未变化'):
            self.ops.scroll_to({'text': 'missing'}, {'text': '确定'})
        for direction, distance in (('around', 0.5), ('up', float('nan')), ('up', True), ('up', 1)):
            with self.subTest(direction=direction, distance=distance), self.assertRaises(ValueError):
                self.ops.swipe({'text': '确定'}, direction, distance)
        for count in (0, 11, True):
            with self.subTest(count=count), self.assertRaises(ValueError):
                self.ops.scroll_to({'text': 'missing'}, {'text': '确定'}, max_swipes=count)

    def test_offline_target_layout_checks_the_trigger_and_its_scope(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            node = lambda text, children: {'attributes': {'text': text, 'bounds': '[0,0][100,100]'}, 'children': children}
            layout = node('', [node('first', [node('item', [])]), node('second', [node('item', [])])])
            (root / 'layout.json').write_text(json.dumps(layout), encoding='utf-8')
            trigger = {'op': 'click_at', 'args': [{'text': 'item'}, 0.5, 1.05]}
            cases = {'cases': [{'id': 'c', 'branches': [{'id': 'b', 'phaseTrigger': 'tap'}],
                                'phaseActions': {'tap': {'before': [trigger]}}}]}
            index = root / 'target-layouts.json'
            index.write_text(json.dumps([dict(caseId='c', branchId='b', phase='before', layout='layout.json')]), encoding='utf-8')
            worker = str(Path(__file__).with_name('worker.py'))
            def check():
                file = root / 'test-cases.json'
                file.write_text(json.dumps(cases), encoding='utf-8')
                with patch.object(sys, 'argv', [worker, 'target-layouts', str(index), '--cases-file', str(file)]):
                    runpy.run_path(worker, run_name='__main__')
            with self.assertRaisesRegex(ValueError, 'c/b/before.*实际2'):
                check()
            trigger['args'].append({'text': 'second'})
            check()

            branch = cases['cases'][0]['branches'][0]
            branch['navigation'] = [{'id': 'S1', 'action': 'launch', 'expectAnchor': {'text': 'gone'}},
                                    {'id': 'S2', 'action': 'swipe', 'container': {'text': 'first'}}]
            def nav(step, kind):
                index.write_text(json.dumps([dict(caseId='c', branchId='b', phase='before', layout='layout.json',
                                                  routeStep=step, check=kind)]), encoding='utf-8')
                check()
            with self.assertRaisesRegex(ValueError, 'S1.*实际0'):
                nav('S1', 'anchor')
            nav('S2', 'target')

    def test_worker_probe_uses_connector_and_validates_capture_without_app_launch(self):
        hypium = types.ModuleType('hypium'); connector = types.ModuleType('hypium.uidriver.device_connector')
        pillow = types.ModuleType('PIL'); pillow.__version__ = '13.0.0'
        device = object(); connected = []
        def connect(kind, device_sn):
            connected.append((kind, device_sn)); return device
        connector.connect_device = connect
        driver = Driver()
        driver.start_app = lambda *_: self.fail('probe must not launch an app')
        hypium.UiDriver = lambda d: driver if d is device else self.fail('wrong device')
        modules = {'hypium': hypium, 'hypium.uidriver.device_connector': connector, 'PIL': pillow}
        with patch.dict(sys.modules, modules), patch('importlib.metadata.version', return_value='6.1.0.210'), \
             patch.object(sys, 'argv', ['worker.py', 'probe', 'SERIAL']), patch.object(sys, 'version_info', (3, 12, 0)), \
             patch('runtime.validate_image', return_value='jpeg'), patch('runtime.configure_hdc', return_value='selected-hdc'):
            runpy.run_path(str(Path(__file__).with_name('worker.py')), run_name='__main__')
        self.assertEqual(connected, [('hdc', 'SERIAL')])
        self.assertTrue(driver.closed)

    def branch_fixture(self):
        case = json.loads(json.dumps(self.case))
        case['branches'] = [{'id': 'B1', 'pointId': 'confirm', 'state': {'button': '确定'}, 'reset': '实际读取按钮',
            'navigation': [{'id': 'S1', 'action': 'launch', 'expectAnchor': {'text': '确定'}}],
            'trigger': [{'op': 'click', 'args': [{'text': '确定'}]}]}]
        case['assertions'][0]['branchId'] = 'B1'
        case['capturePoints'] = [{'id': 'overview', 'branchId': 'B1', 'region': 'overview', 'assertionIds': ['A1']},
                                 {'id': 'target', 'branchId': 'B1', 'region': 'target', 'assertionIds': ['A1']}]
        branch = {'id': 'B1',
            'verify_preconditions': [{'op': 'require_visible', 'args': [{'text': '确定'}], 'save': 'before'},
                {'op': 'data_ready', 'args': [{'button': {'$ref': ['before', 'attributes', 'text']}}]}],
            'navigate': [{'op': 'route_step', 'args': ['S1']}],
            'verify_target': [{'op': 'require_visible', 'args': [{'text': '确定'}]}],
            'scenarios': [{'op': 'capture', 'args': ['overview']}, {'op': 'trigger_branch'},
                {'op': 'require_visible', 'args': [{'text': '确定'}], 'save': 'after'},
                {'op': 'check', 'args': ['A1', {'$ref': ['after', 'attributes', 'text']}]},
                {'op': 'capture', 'args': ['target']}]}
        return case, {'schemaVersion': 2, 'branches': [branch]}

    def test_branch_execution_verifies_state_route_and_capture_order(self):
        case, source = self.branch_fixture()
        program = parse_case(json.dumps(source), case)
        ops = Operations(Driver(), self.temp.name, case, 'before', 'R1', 1)
        result = run_case(program, 'frozen-hash', ops, {'package': 'pkg', 'ability': 'Ability'})
        self.assertEqual(result['branches'][0]['status'], 'EXECUTED')
        self.assertEqual(result['branches'][0]['routeSteps'], 1)
        self.assertEqual(result['branches'][0]['dataState']['actual'], {'button': '确定'})
        self.assertEqual([c['captureId'] for c in result['captures']], ['overview', 'target'])
        self.assertTrue(all(c['branchId'] == 'B1' for c in result['captures']))
        self.assertTrue(ops.driver.closed)

    def test_input_guard_reads_the_target_before_trigger(self):
        case, source = self.branch_fixture()
        source['branches'][0]['verify_target'] = [{'op': 'require_text', 'args': [{'key': 'weight', 'type': 'TextInput'}, '']}]
        program = parse_case(json.dumps(source), case)
        for text in ('', '1', None):
            with self.subTest(text=text):
                driver = Driver()
                driver.UiTree = Tree()
                attributes = {'key': 'weight', 'type': 'TextInput', 'bounds': '[0,0][20,20]'}
                if text is not None:
                    attributes['text'] = text
                driver.UiTree.root = {**Tree.root, 'children': [*Tree.root['children'], {'attributes': attributes}]}
                ops = Operations(driver, self.temp.name, case, 'before', 'R1', 1)
                result = run_case(program, 'hash', ops, {'package': 'pkg', 'ability': 'Ability'})
                branch = result['branches'][0]
                self.assertEqual(branch['status'], 'EXECUTED' if text == '' else 'BLOCKED')
                if text != '':
                    self.assertIsNone(branch.get('triggeredAt'))
                    self.assertFalse(result['captures'])

    def test_branch_parser_rejects_order_drift_constant_and_pretrigger_actuals(self):
        case, original = self.branch_fixture()
        for change in ('order', 'constant', 'old_observation', 'navigation', 'reset'):
            program = json.loads(json.dumps(original)); b = program['branches'][0]
            if change == 'order': b['scenarios'][0], b['scenarios'][-1] = b['scenarios'][-1], b['scenarios'][0]
            if change == 'constant': b['scenarios'][3]['args'][1] = '确定'
            if change == 'old_observation': b['scenarios'][3]['args'][1] = {'$ref': ['before', 'attributes', 'text']}
            if change == 'navigation': b['navigate'] = []
            if change == 'reset': b['verify_preconditions'][-1]['args'][0] = {'button': '确定'}
            with self.subTest(change=change), self.assertRaises(ValueError): parse_case(json.dumps(program), case)

    def test_blocked_branch_keeps_independent_sibling_and_failed_function_keeps_capture(self):
        case, program = self.branch_fixture()
        second = json.loads(json.dumps(case['branches'][0])); second['id'] = 'B2'; case['branches'].append(second)
        assertion = {**case['assertions'][0], 'id': 'A2', 'branchId': 'B2', 'beforeExpected': 'wrong'}
        case['assertions'].append(assertion)
        case['capturePoints'] += [{**cp, 'id': cp['id'] + '2', 'branchId': 'B2', 'assertionIds': ['A2']} for cp in list(case['capturePoints'])]
        branch_program = json.loads(json.dumps(program['branches'][0])); branch_program['id'] = 'B2'
        for step in branch_program['scenarios']:
            if step['op'] == 'capture': step['args'][0] += '2'
            if step['op'] == 'check': step['args'][0] = 'A2'
        program['branches'].append(branch_program)
        case['branches'][0]['trigger'] = [{'op': 'input', 'args': [{'text': 'missing'}, 'x']}]
        ops = Operations(Driver(), self.temp.name, case, 'before', 'R1', 1)
        with patch.object(ops, 'input', side_effect=RuntimeError('login required')):
            result = run_case(parse_case(json.dumps(program), case), 'hash', ops, {'package': 'pkg', 'ability': 'Ability'})
        self.assertEqual([b['status'] for b in result['branches']], ['BLOCKED', 'EXECUTED'])
        self.assertEqual(result['observations'][0]['status'], 'FAIL')
        self.assertIn('target2', [c['captureId'] for c in result['captures']])

    def test_business_absence_fails_assertion_and_preserves_capture(self):
        case, program = self.branch_fixture()
        case['assertions'][0]['beforeExpected'] = True
        scenario = program['branches'][0]['scenarios']
        scenario[2] = {'op': 'observe', 'args': [{'text': '保存成功'}, None, 0.01], 'save': 'after'}
        scenario[3]['args'][1] = {'$ref': ['after', 'present']}
        result = run_case(parse_case(json.dumps(program), case), 'hash',
                          Operations(Driver(), self.temp.name, case, 'before', 'R', 1), {'package': 'pkg', 'ability': 'A'})
        self.assertEqual(result['branches'][0]['status'], 'EXECUTED')
        self.assertEqual(result['observations'][0]['status'], 'FAIL')
        self.assertIs(result['observations'][0]['actual'], False)
        self.assertIn('target', [c['captureId'] for c in result['captures']])
        self.assertFalse(self.ops.observe({'text': 'missing'}, timeout=0.01, present=False)['present'])
        with patch.object(self.ops, 'tree', side_effect=RuntimeError('disconnected')):
            with self.assertRaisesRegex(RuntimeError, 'disconnected'): self.ops.observe({'text': 'missing'})
        with self.assertRaisesRegex(RuntimeError, '实际0'): self.ops.observe({'text': 'missing'}, {'text': 'scope-missing'})
        with patch.object(self.ops, 'require_visible', side_effect=AmbiguousTargetError('ambiguous')):
            with self.assertRaises(AmbiguousTargetError): self.ops.observe({'text': '确定'})

    def test_stateful_reset_requires_new_observation_and_rejects_late_mutation(self):
        case, program = self.branch_fixture()
        case['branches'][0]['statePolicy'] = {'kind': 'STATEFUL', 'reason': 'button state'}
        with self.assertRaisesRegex(ValueError, '先完成复位'): parse_case(json.dumps(program), case)
        steps = program['branches'][0]['verify_preconditions']
        steps.insert(1, {'op': 'reset_done'})
        with self.assertRaisesRegex(ValueError, '设备观测'): parse_case(json.dumps(program), case)
        steps[0], steps[1] = steps[1], steps[0]
        valid = parse_case(json.dumps(program), case)
        result = run_case(valid, 'hash', Operations(Driver(), self.temp.name, case, 'before', 'R', 1), {'package': 'pkg', 'ability': 'A'})
        branch = result['branches'][0]
        self.assertEqual(branch['status'], 'EXECUTED')
        self.assertLessEqual(branch['resetAt'], branch['dataState']['verifiedAt'])
        steps.insert(1, {'op': 'click', 'args': [{'text': '确定'}]})
        with self.assertRaisesRegex(ValueError, '先核对状态'): parse_case(json.dumps(program), case)

    def test_configured_hdc_wins_over_other_sdk_in_path(self):
        root = Path(self.temp.name)
        first, second = root / 'sdk one 中文', root / 'sdk two'
        first.mkdir(); second.mkdir()
        name = 'hdc.exe' if os.name == 'nt' else 'hdc'
        selected, other = first / name, second / name
        for file in (selected, other):
            file.write_bytes(b'fake executable'); file.chmod(0o755)
        with patch.dict(os.environ, {'PATH': str(second)}):
            self.assertTrue(os.path.samefile(shutil.which('hdc'), other))
            self.assertEqual(configure_hdc(str(selected)), str(selected.resolve()))
            self.assertTrue(os.path.samefile(shutil.which('hdc'), selected))
        renamed = first / ('custom.exe' if os.name == 'nt' else 'custom')
        renamed.write_bytes(b'fake'); renamed.chmod(0o755)
        with patch.dict(os.environ, {'PATH': str(second)}):
            with self.assertRaisesRegex(RuntimeError, '不一致'): configure_hdc(str(renamed))

if __name__ == '__main__': unittest.main()
