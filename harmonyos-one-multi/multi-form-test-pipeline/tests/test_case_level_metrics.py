"""v2.2.143 用例维度口径回归：三色卡/通过率按用例分账，检测项口径保留为对照行。

用户裁决 2026-10-27：报告主指标从检测项维度切换到用例维度——
通过/问题/跳过按用例计数，通过率 = 通过用例 ÷（总用例 − 跳过 − 待判定）。
"""
import json
import sys
from pathlib import Path
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'assets' / 'hypium'))
from report_builder import build_report, case_level_outcome, case_level_counts


def _write_case(root, name, result=None, receipt=None):
    d = Path(root) / 'cases' / name
    d.mkdir(parents=True)
    (d / 'case.json').write_text(json.dumps({'id': name, 'name': name}), encoding='utf-8')
    if result is not None:
        (d / 'result.json').write_text(json.dumps(result), encoding='utf-8')
    if receipt is not None:
        (d / 'execution-receipt.json').write_text(json.dumps(receipt), encoding='utf-8')
    return d


class CaseLevelOutcomeTests(unittest.TestCase):
    def test_buckets(self):
        checks = [
            # 通过：有通过判定且无失败判定（skip 项不拖累用例）
            ({'execution_status': 'executed', 'total': 4, 'passed': 3, 'failed': 0,
              'skipped': 1, 'results': [{'verdict': 'pass'}] * 3 + [{'verdict': 'skip'}]},
             'pass'),
            # 问题：UX 判定未通过
            ({'execution_status': 'executed', 'total': 1, 'passed': 0, 'failed': 1,
              'skipped': 0, 'results': [{'verdict': 'fail'}]}, 'fail'),
            # 问题：形态不可达 = 执行错误 = 真实发现（v2.2.34 精神沿用）
            ({'execution_status': 'env_mismatch',
              'env_block': {'kind': 'form_unreachable', 'reason': '无折叠设备'}}, 'fail'),
            # 问题：登录墙（v2.2.93 计问题进分母）
            ({'login_wall': True}, 'fail'),
            # 问题：页面不符（导航未达，执行侧归因展示于异常表）
            ({'page_mismatch': 1}, 'fail'),
            # 跳过：门禁（数据不足）
            ({'execution_status': 'not_executed_gated',
              'skip_reason': 'test_data_insufficient', 'total': 1, 'passed': 0,
              'failed': 0, 'skipped': 1, 'results': [{'verdict': 'skip'}]}, 'skip'),
            # 跳过：环境受阻（通道死等非真实发现，v2.2.23 精神剔出分母）
            ({'execution_status': 'env_mismatch',
              'env_block': {'kind': 'rotation_channel_dead'}}, 'skip'),
            # 跳过：全部检测项不适用
            ({'execution_status': 'executed', 'total': 1, 'passed': 0, 'failed': 0,
              'skipped': 1, 'results': [{'verdict': 'skip'}]}, 'skip'),
            # 待判定：判定中断未重判（v2.2.61 精神剔出分母）
            ({'execution_status': 'executed', 'total': 1, 'passed': 0, 'failed': 0,
              'skipped': 0, 'interrupted': 1,
              'results': [{'verdict': 'fail', 'interrupted': True}]}, 'pending'),
        ]
        for result, expected in checks:
            case = {'result': result, 'execution': {}}
            self.assertEqual(case_level_outcome(case), expected, result)

    def test_counts_and_rate(self):
        entries = [
            {'result': {'execution_status': 'executed', 'total': 1, 'passed': 1,
                        'results': [{'verdict': 'pass'}]}, 'execution': {}},
            {'result': {'execution_status': 'executed', 'total': 1, 'failed': 1,
                        'results': [{'verdict': 'fail'}]}, 'execution': {}},
            {'result': {'execution_status': 'not_executed_gated'}, 'execution': {}},
            {'result': {'execution_status': 'executed', 'interrupted': 1,
                        'results': [{'verdict': 'fail', 'interrupted': True}]},
             'execution': {}},
        ]
        c = case_level_counts(entries)
        self.assertEqual((c['pass'], c['fail'], c['skip'], c['pending']), (1, 1, 1, 1))
        self.assertEqual(c['judged'], 2)
        self.assertEqual(c['pass_rate'], 50.0)


class ReportRenderTests(unittest.TestCase):
    @staticmethod
    def _fixture_run(root):
        # 检测项口径预期：total 8（含形态错误 1）/ 通过 4 / 问题 1 / 跳过 2 / 中断 1
        # / v1 跳过剔出分母 1 → 检测项通过率 4/6 ≈ 66.7%；
        # 用例口径预期：通过 2 / 问题 2 / 跳过 3 / 待判定 1 → 2/4 = 50.0%
        _write_case(root, 'ADAPT-PASS-1', {'execution_status': 'executed', 'total': 1,
                   'passed': 1, 'failed': 0, 'skipped': 0,
                   'results': [{'verdict': 'pass', 'reason': 'ok'}]},
                   {'status': 'executed'})
        _write_case(root, 'ADAPT-PASS-2-MIXED', {'execution_status': 'executed', 'total': 3,
                   'passed': 3, 'failed': 0, 'skipped': 1,
                   'results': [{'verdict': 'pass'}, {'verdict': 'pass'}, {'verdict': 'skip'}]},
                   {'status': 'executed'})
        _write_case(root, 'ADAPT-FAIL-1', {'execution_status': 'executed', 'total': 1,
                   'passed': 0, 'failed': 1, 'skipped': 0,
                   'results': [{'verdict': 'fail', 'reason': '布局越界'}]},
                   {'status': 'executed'})
        _write_case(root, 'ADAPT-ERR-FORM', {'execution_status': 'env_mismatch', 'total': 1,
                   'passed': 0, 'failed': 0, 'skipped': 0,
                   'env_block': {'kind': 'form_unreachable', 'reason': '无折叠设备'}})
        _write_case(root, 'ADAPT-GATE-1', {'execution_status': 'not_executed_gated',
                   'skip_reason': 'test_data_insufficient', 'total': 1, 'passed': 0,
                   'failed': 0, 'skipped': 1, 'results': [{'verdict': 'skip'}]})
        _write_case(root, 'ADAPT-ENV-1', {'execution_status': 'env_mismatch', 'total': 1,
                   'passed': 0, 'failed': 0, 'skipped': 0,
                   'env_block': {'kind': 'rotation_channel_dead', 'reason': '通道死'}})
        _write_case(root, 'ADAPT-SKIP-1', {'execution_status': 'executed',
                   'schema_version': 'ux-judge.result/v1', 'total': 1,
                   'passed': 0, 'failed': 0, 'skipped': 1,
                   'results': [{'verdict': 'skip'}]},
                   {'status': 'executed'})
        _write_case(root, 'ADAPT-INT-1', {'execution_status': 'executed', 'total': 1,
                   'passed': 0, 'failed': 0, 'skipped': 0, 'interrupted': 1,
                   'results': [{'verdict': 'fail', 'interrupted': True}]},
                   {'status': 'executed'})

    def test_case_level_cards_and_item_reference(self):
        with tempfile.TemporaryDirectory() as root:
            self._fixture_run(root)
            html = build_report(root, 'Case level')
            # 新标签（用户指定文案）
            self.assertIn('生成 / 实执行(测试用例)', html)
            self.assertIn('用例通过率（跳过用例剔出分母）', html)
            self.assertIn('通过 / 问题 / 跳过（测试用例） / 待判定', html)
            # 旧检测项口径标签退场
            self.assertNotIn('通过率（分母含形态错误）', html)
            # 用例口径数字：2/2/3 + 待判定 1，通过率 50.0% = 2 ÷ (8−3−1)
            self.assertIn('50.0%', html)
            self.assertIn('通过 2 / 计分 4', html)
            self.assertIn('待判定 1 例不计分母', html)
            # 检测项对照行保留（纯数字，无口径文案）
            self.assertIn('检测项对照：通过 4 / 问题 1 / 跳过 2 · 66.7%', html)
            self.assertIn('检测项判定（实执行+形态错误）', html)
            # 问题侧归因拆分：UX判定未通过 1 + 执行失败或受阻 1（形态错误计问题侧）
            self.assertIn('UX判定未通过 1 · 执行失败或受阻 1', html)
            # 报告不携带版本号记账与口径定义文案（用户裁决 2026-10-27 复议）
            self.assertNotIn('v2.2.143 口径', html)
            self.assertNotIn('精神沿用', html)
            # 执行结果分节仍按 case_outcome 展示（环境受阻在异常表，不在问题表）
            self.assertIn('执行与判定异常', html)

    def test_supplementary_mode_adapt_rows_only(self):
        with tempfile.TemporaryDirectory() as root:
            sup = {'schema': 'onemulti.supplementary-health/v1', 'healthItemIds': ['UX-H-01']}
            _write_case(root, 'ADAPT-SUP-1', {'execution_status': 'executed', 'total': 2,
                       'passed': 1, 'failed': 1, 'skipped': 0,
                       'supplementary_health': sup,
                       'results': [{'item_id': 'B01-CP1', 'verdict': 'pass'},
                                   {'item_id': 'UX-H-01', 'verdict': 'fail'}]},
                       {'status': 'executed'})
            (Path(root) / '03-ux-health-report.json').write_text(json.dumps(
                {'health_summary': {'pass': 0, 'fail': 1},
                 'adapt_summary': {'pass': 1, 'fail': 0}}), encoding='utf-8')
            html = build_report(root, 'Supplementary')
            self.assertIn('Adapt 用例通过率（跳过用例剔出分母）', html)
            # Health 附加行 fail 不拖累 Adapt 用例口径：1 通过用例 / 1 = 100%
            self.assertIn('100.0%', html)
            self.assertIn('通过 1 / 计分 1', html)


if __name__ == '__main__':
    unittest.main()
