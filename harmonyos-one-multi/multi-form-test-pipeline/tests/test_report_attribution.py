"""回调引用与报告展示归因回归，不连接设备。"""
import copy
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'assets' / 'hypium'))
from scenario_coverage_lint import _func_called
from report_builder import case_outcome, collect_case, build_report


class CallbackTests(unittest.TestCase):
    def test_callback_and_direct_call(self):
        for use in ('scan(on_screen=shot)', 'scan(shot)', 'shot()'):
            self.assertTrue(_func_called(['def shot():', '    pass', use], 'shot', 1))

    def test_text_and_unused_reference_are_not_calls(self):
        for use in ('# scan(shot)', 's = "shot()"', 'alias = shot', 'scan(other)'):
            self.assertFalse(_func_called(['def shot():', '    pass', use], 'shot', 1))


class AttributionTests(unittest.TestCase):
    def test_post_judgment_data_skip_keeps_actual_model_usage(self):
        from llm_judge import collect_run_report
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root) / "cases" / "data-review"
            folder.mkdir(parents=True)
            result = dict(execution_status="not_executed_gated", skip_reason="test_data_insufficient",
                          reason="三列布局要求至少3条，已确认数据源仅1条", total=1, passed=0, failed=0,
                          skipped=1, results=[dict(item_id="columns", verdict="skip", reason="数据不足")],
                          tokens=dict(prompt_tokens=100, completion_tokens=20, total_tokens=120))
            (folder / "result.json").write_text(json.dumps(result), encoding="utf-8")
            report = collect_run_report(root)
            self.assertEqual(report["tokens_total"]["total_tokens"], 120)
            self.assertEqual(report["executed_cases"], 0)
            self.assertEqual(report["gated_cases"], 1)
            self.assertEqual(report["pass_rate"], 0)

    def test_data_skip_preserves_reason_and_excludes_ux_denominator(self):
        from llm_judge import collect_run_report
        reason = '需要至少3个物品，实际仅1个，无法验证三列布局'
        result = {'execution_status': 'not_executed_gated',
                  'skip_reason': 'test_data_insufficient', 'reason': reason,
                  'total': 1, 'passed': 0, 'failed': 0, 'skipped': 1,
                  'results': [{'verdict': 'skip', 'reason': reason}]}
        with tempfile.TemporaryDirectory() as root:
            case_dir = Path(root) / 'cases' / 'data-skip'
            case_dir.mkdir(parents=True)
            (case_dir / 'result.json').write_text(json.dumps(result), encoding='utf-8')
            (case_dir / 'execution-receipt.json').write_text(
                json.dumps({'status': 'skipped', 'reason': reason}), encoding='utf-8')
            self.assertEqual(case_outcome(collect_case(str(case_dir))), ('skip', reason))
            html = build_report(root, 'Data skip')
            self.assertIn(reason, html)
            self.assertNotIn('报告完整性警告', html)
            report = collect_run_report(root)
            self.assertEqual(report['executed_cases'], 0)
            self.assertEqual(report['gated_cases'], 1)
            self.assertEqual(report['tokens_total']['total_tokens'], 0)

    def test_classification_preserves_inputs(self):
        fixtures = [
            ({'login_wall': True}, {}, 'execution_failure'),
            ({'exec_verdict': 'fail'}, {}, 'execution_failure'),
            ({'page_mismatch': 1}, {}, 'execution_failure'),
            ({'interrupted': 1}, {}, 'judgment_failure'),
            ({'blocked': 1}, {}, 'judgment_failure'),
            ({'passed': 1}, {}, 'pass'),
            ({}, {'status': 'executed'}, 'pending'),
            ({'passed': 1}, {'status': 'failed'}, 'execution_failure'),
            ({'page_mismatch': 1, 'results': [{'verdict': 'fail'}]}, {}, 'ux_fail'),
        ]
        for result, receipt, expected in fixtures:
            case = {'result': result, 'execution': receipt}
            before = copy.deepcopy(case)
            self.assertEqual(case_outcome(case)[0], expected)
            self.assertEqual(case, before)

    def test_report_reads_receipt_and_keeps_raw_result(self):
        with tempfile.TemporaryDirectory() as root:
            case_dir = Path(root) / 'cases' / 'blocked-case'
            case_dir.mkdir(parents=True)
            result = {'total': 1, 'passed': 0, 'failed': 1, 'skipped': 0,
                      'success': False, 'results': [{'verdict': 'fail', 'reason': 'original'}]}
            (case_dir / 'result.json').write_text(json.dumps(result), encoding='utf-8')
            (case_dir / 'execution-receipt.json').write_text(
                json.dumps({'status': 'failed', 'reason': '<navigation failed>'}), encoding='utf-8')
            collected = collect_case(str(case_dir))
            self.assertEqual(case_outcome(collected)[0], 'execution_failure')
            report = build_report(root, 'Regression')
            self.assertIn('&lt;navigation failed&gt;', report)
            self.assertNotIn('<navigation failed>', report)
            self.assertEqual(json.loads((case_dir / 'result.json').read_text()), result)


if __name__ == '__main__':
    unittest.main()
