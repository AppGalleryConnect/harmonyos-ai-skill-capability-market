"""上游v105/109/113回归：密度、定位身份、实际目标页守卫。离线，不操作设备。"""
import ast
import json
from pathlib import Path
import sys
import unittest
import tempfile
from unittest.mock import Mock, patch

LIB = Path(__file__).resolve().parents[1] / "assets" / "hypium"
sys.path.insert(0, str(LIB))
from assets.hypium import device_gate
from assets.hypium.hypium_lib import HypiumCaseRunner
from navigation_policy import navigation_errors
from assets.hypium.scenario_coverage_lint import lint_run


class DensityTests(unittest.TestCase):
    def test_logical_density_wins_over_physical_and_legacy(self):
        with patch.object(device_gate, '_hdc_shell', return_value='DPI<440, 440>\nDensity: 2.5\n') as shell:
            self.assertEqual(device_gate.read_device_density('assigned', 'densityDpi[440]'), 400)
            self.assertEqual(shell.call_count, 1)
            self.assertEqual(shell.call_args.args[0], 'assigned')

    def test_physical_dpi_not_used_and_legacy_fallback(self):
        for legacy, expected in [('screen[1080x2400] densityDpi[420]', 420), ('DPI<440,440>', 0), ('', 0)]:
            with self.subTest(legacy=legacy), patch.object(device_gate, '_hdc_shell', return_value='DPI<440, 440>'):
                self.assertEqual(device_gate.read_device_density('assigned', legacy), expected)

    def test_probe_classification_uses_logical_density(self):
        def shell(sn, args, **kw):
            if 'DisplayManagerService' in args:
                return 'Density: 2.5'
            if 'RenderService' in args:
                return 'screen[1080x2400]'
            return ''
        with patch.object(device_gate, '_hdc_shell', side_effect=shell), patch.object(device_gate, 'classify_device', return_value=('phone', 'test')) as classify:
            record = device_gate._probe_one('assigned', {})
            self.assertEqual(record['dpi'], 400)
            self.assertEqual(classify.call_args.args[6], 400)

    def test_form_probe_reuses_reader_and_preserves_unknown(self):
        # 只加载函数，避免probe_forms的历史模块顶层设备参数解析。
        tree = ast.parse((LIB / 'probe_forms.py').read_text(encoding='utf-8'))
        node = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'read_density')
        reader = Mock(side_effect=[400, 0])
        scope = {'read_device_density': reader}
        exec(compile(ast.Module(body=[node], type_ignores=[]), '<form-density>', 'exec'), scope)
        self.assertEqual(scope['read_density']('assigned'), 400)
        self.assertIsNone(scope['read_density']('assigned'))


class LocatorTests(unittest.TestCase):
    def runner(self):
        runner = HypiumCaseRunner.__new__(HypiumCaseRunner)
        runner.find_component = Mock()
        runner.dump_tree = Mock(return_value=None)
        return runner

    def test_missing_id_never_clicks_same_type(self):
        runner = self.runner()
        other = Mock()
        runner.find_component.side_effect = [None, other]
        self.assertFalse(runner.click_smart(ident='target', type='Button', wait_after=0))
        self.assertEqual(runner.find_component.call_count, 1)
        other.click.assert_not_called()

    def test_explicit_text_fallback_is_preserved(self):
        runner = self.runner()
        target = Mock()
        runner.find_component.side_effect = [None, target]
        self.assertIs(runner.find_smart(ident='target', text='真实目标', type='Button'), target)

    def test_type_only_and_id_hit_still_work(self):
        runner = self.runner()
        target = Mock()
        runner.find_component.return_value = target
        self.assertIs(runner.find_smart(type='Button'), target)
        self.assertIs(runner.find_smart(ident='target', type='Button'), target)


class TargetGuardTests(unittest.TestCase):
    def source(self, guard="runner.require_visible({'key': 'target'})", entry=None):
        return ('def navigate(): pass\ndef scenarios(): runner.capture("top", capture_id="top")\n'
                'def verify_target():\n    ' + guard + '\n' +
                (entry or 'navigate()\nverify_target()\nscenarios()\n'))

    def test_real_guards_accepted(self):
        self.assertEqual(navigation_errors(self.source()), [])
        self.assertEqual(navigation_errors(self.source("assert runner.verify_page('目标页', ['独有文本'])")), [])

    def test_false_guards_rejected(self):
        for guard in ['pass # runner.require_visible({})', '"runner.require_visible({})"',
                      'runner.verify_page("目标", ["文本"])', 'return\n    runner.require_visible({"key":"target"})',
                      'if False:\n        runner.require_visible({"key":"target"})',
                      'def unused():\n        runner.require_visible({"key":"target"})']:
            with self.subTest(guard=guard):
                self.assertTrue(navigation_errors(self.source(guard)))

    def test_missing_call_wrong_order_and_dead_entry_rejected(self):
        for entry in ['navigate()\nscenarios()', 'verify_target()\nnavigate()\nscenarios()',
                      'def unused():\n    navigate()\n    verify_target()\n    scenarios()']:
            with self.subTest(entry=entry):
                self.assertTrue(navigation_errors(self.source(entry=entry)))

    def test_failed_target_never_captures(self):
        source = self.source()
        self.assertFalse(navigation_errors(source))
        runner = Mock()
        runner.require_visible.side_effect = RuntimeError('目标页不符')
        with self.assertRaisesRegex(RuntimeError, '目标页不符'):
            exec(source, {'runner': runner})
        runner.capture.assert_not_called()

    def test_lint_and_generator_share_target_policy(self):
        from generate_case_script import check_script
        source = 'def verify_preconditions(): assert True\n' + self.source()
        check_script(source)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'cases' / 'DEMO'
            root.mkdir(parents=True)
            (root / 'case.json').write_text(json.dumps({'caseId':'DEMO'}), encoding='utf-8')
            script = root / 'hypium_script.py'
            script.write_text(source, encoding='utf-8')
            self.assertFalse(any(x['intent'] == 'target_page_guard' for x in lint_run(tmp)['violations']))
            broken = source.replace('verify_target()\nscenarios()', 'scenarios()')
            script.write_text(broken, encoding='utf-8')
            self.assertTrue(any(x['intent'] == 'target_page_guard' for x in lint_run(tmp)['violations']))
            with self.assertRaisesRegex(ValueError, '执行入口'):
                check_script(broken)
