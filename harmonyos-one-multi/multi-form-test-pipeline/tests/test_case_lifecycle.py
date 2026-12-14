import json
import tempfile
import unittest
from pathlib import Path
from assets.hypium.case_lifecycle import sync_case, inferred
from assets.hypium.ux_result_import import mark_judging

class LifecycleTests(unittest.TestCase):
    def test_inference(self):
        for receipt, expected in [("", "pending"),("running", "executing"),("executed", "pending_judgment"),("blocked", "blocked"),("skipped", "skipped"),("failed", "error")]:
            self.assertEqual(inferred({}, {}, {"status": receipt})[0], expected)
        for verdict, expected in [("pass","passed"),("fail","judging"),("skip","skipped"),("blocked","blocked")]:
            self.assertEqual(inferred({}, {"results":[{"verdict":verdict}]}, {})[0], expected)
        self.assertEqual(inferred({}, {"execution_status":"not_executed_gated"}, {})[0], "blocked")

    def test_receipt_preserved_and_evidence_time_stable(self):
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp)
            (folder/"case.json").write_text('{"caseId":"A"}')
            path=folder/"execution-receipt.json"
            path.write_text('{"status":"executed","evidence":["a.png"]}')
            original=path.stat().st_mtime_ns
            self.assertEqual(sync_case(folder)["status"], "pending_judgment")
            self.assertEqual(sync_case(folder)["evidence_mtime_ns"], original)
            self.assertEqual(json.loads(path.read_text(encoding='utf-8'))["evidence"], ["a.png"])

    def test_mark_judging_validates_receipt_and_allows_retry(self):
        # v2.2.148：subagent 编排的判定前标记入口。缺回执/未采证拒绝并保持原状态；
        # 判定中允许重试标记（emit/ingest 失败可恢复重走编排）。
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp)
            (folder/"case.json").write_text('{"caseId":"A"}')
            (folder/"captures.json").write_text('[]')
            with self.assertRaisesRegex(ValueError,"回执"):
                mark_judging(folder)
            (folder/"execution-receipt.json").write_text('{"status":"running"}')
            with self.assertRaisesRegex(ValueError,"已采证"):
                mark_judging(folder)
            (folder/"execution-receipt.json").write_text('{"status":"executed"}')
            self.assertEqual(mark_judging(folder),{"case_id":"A","status":"judging"})
            self.assertEqual(sync_case(folder)["status"],"judging")
            self.assertEqual(mark_judging(folder),{"case_id":"A","status":"judging"})

    def test_mark_judging_blocks_rejudging_completed_result(self):
        # 已有本轮完成判定（result 不早于采证）→ 拒绝重判，防止 subagent 编排覆盖
        from assets.hypium.ux_result_import import import_result
        from test_ux_result_import import sample
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp)
            (folder/"case.json").write_text('{"caseId":"CASE-1"}')
            (folder/"captures.json").write_text('[]')
            (folder/"execution-receipt.json").write_text('{"status":"executed"}')
            native=folder/"result.json"
            native.write_text(json.dumps(sample()))
            import_result(folder,native)
            with self.assertRaisesRegex(ValueError,"已有本轮判定"):
                mark_judging(folder)

    def test_ingest_product_import_marks_passed(self):
        # 编排全链：mark-judging → ingest 落盘 result.json → --result 接入 → passed
        from assets.hypium.ux_result_import import import_result
        from test_ux_result_import import sample
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp)
            (folder/"case.json").write_text('{"caseId":"CASE-1"}')
            (folder/"captures.json").write_text('[]')
            (folder/"execution-receipt.json").write_text('{"status":"executed"}')
            mark_judging(folder)
            native=folder/"result.json"
            native.write_text(json.dumps(sample()))
            import_result(folder,native)
            self.assertEqual(sync_case(folder)["status"],"passed")
            self.assertTrue((folder/"ux-judge-result.json").exists())

    def test_completed_review_unfreezes_identical_judging_fingerprint(self):
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp)
            (folder/'case.json').write_text('{"caseId":"A"}')
            (folder/'execution-receipt.json').write_text('{"status":"executed"}')
            (folder/'evidence.png').write_bytes(b'evidence')
            data={'case_id':'A','results':[{'item_id':'UX-H-01','verdict':'fail'}],
                  'execution_review':{'items':[{'item_id':'UX-H-01','decision':'uncertain','reason':'已检查，保留未通过', 'evidence':['evidence.png']}]}}
            (folder/'result.json').write_text(json.dumps(data))
            frozen=sync_case(folder,'judging')
            self.assertEqual(sync_case(folder)['status'],'failed')
            self.assertEqual(sync_case(folder)['result_fingerprint'],frozen['result_fingerprint'])
            self.assertEqual(json.loads((folder/'result.json').read_text(encoding='utf-8')),data)

    def test_incomplete_review_does_not_become_failed_or_passed(self):
        with tempfile.TemporaryDirectory() as temp:
            folder=Path(temp)
            (folder/'case.json').write_text('{"caseId":"A"}')
            (folder/'execution-receipt.json').write_text('{"status":"executed"}')
            (folder/'result.json').write_text(json.dumps({'results':[{'item_id':'UX-H-01','verdict':'fail'}],'execution_review':{'items':[]}}))
            sync_case(folder,'judging')
            self.assertEqual(sync_case(folder)['status'],'judging')

    def test_false_positive_review_is_final_pass_with_raw_preserved(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            (folder/'case.json').write_text('{"caseId":"A"}')
            (folder/'execution-receipt.json').write_text('{"status":"executed"}')
            (folder/'evidence.png').write_bytes(b'evidence')
            raw = {'case_id':'A','results':[{'item_id':'check','verdict':'fail'}]}
            (folder/'ux-judge-result.json').write_text(json.dumps(raw))
            final = dict(raw, post_judgment_review=True, failed=1, passed=0,
                         results=[{'item_id':'check','verdict':'pass'}],
                         execution_review={'items':[{'item_id':'check','decision':'false_positive',
                                                   'reason':'Evidence shows no issue','evidence':['evidence.png']}]})
            (folder/'result.json').write_text(json.dumps(final))
            sync_case(folder, 'judging')
            self.assertEqual(sync_case(folder)['status'], 'passed')
            self.assertEqual(sync_case(folder)['status'], 'passed')
            result = json.loads((folder/'result.json').read_text(encoding='utf-8'))
            self.assertEqual((result['passed'],result['failed'],result['success']), (1,0,True))
            self.assertEqual(json.loads((folder/'ux-judge-result.json').read_text(encoding='utf-8')), raw)
            result['execution_review']['items'][0]['evidence'] = []
            (folder/'result.json').write_text(json.dumps(result))
            with self.assertRaises(ValueError):
                sync_case(folder)

    def test_review_refreshes_stale_contract_to_final_state(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            (folder/'case.json').write_text('{"caseId":"A"}')
            (folder/'execution-receipt.json').write_text('{"status":"executed"}')
            (folder/'evidence.png').write_bytes(b'evidence')
            (folder/'ux-judge-result.json').write_text(json.dumps(
                {'case_id':'A','results':[{'item_id':'check','verdict':'fail'}]}))
            final = {'case_id':'A','post_judgment_review':True,
                     'results':[{'item_id':'check','verdict':'pass'}],
                     'contract':{'status':'failed','reason':'导入时推导的旧结论'},
                     'execution_review':{'items':[{'item_id':'check','decision':'false_positive',
                                               'reason':'Evidence shows no issue','evidence':['evidence.png']}]}}
            (folder/'result.json').write_text(json.dumps(final))
            sync_case(folder, 'judging')
            result = json.loads((folder/'result.json').read_text(encoding='utf-8'))
            self.assertEqual(result['contract'], {'status':'passed','reason':None})
            self.assertEqual((result['passed'],result['failed'],result['success']), (1,0,True))
            self.assertEqual(json.loads((folder/'ux-judge-result.json').read_text(encoding='utf-8')),
                             {'case_id':'A','results':[{'item_id':'check','verdict':'fail'}]})
            sync_case(folder)
            self.assertEqual(json.loads((folder/'result.json').read_text(encoding='utf-8'))['contract'],
                             {'status':'passed','reason':None})

    def test_confirmed_fail_contract_survives_review_refresh(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            (folder/'case.json').write_text('{"caseId":"A"}')
            (folder/'execution-receipt.json').write_text('{"status":"executed"}')
            (folder/'evidence.png').write_bytes(b'evidence')
            data = {'case_id':'A','post_judgment_review':True,
                    'results':[{'item_id':'check','verdict':'fail','reason':'real defect'}],
                    'execution_review':{'items':[{'item_id':'check','decision':'confirmed_fail',
                                              'reason':'复核确认真实问题','evidence':['evidence.png']}]}}
            (folder/'result.json').write_text(json.dumps(data))
            sync_case(folder, 'judging')
            result = json.loads((folder/'result.json').read_text(encoding='utf-8'))
            self.assertEqual(result['contract']['status'], 'failed')
            self.assertIn('real defect', result['contract']['reason'])

    def test_review_hook_skips_digest_health_cases(self):
        # v2.2.142：复核契约重推导钩子对 HEALTH-<digest>（v2.2.131 起健康证据
        # 去重用例的实际命名）不生效——两代健康命名都不输出契约字段
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            (folder/'case.json').write_text('{"caseId":"HEALTH-38f5d2faf7b90facd6f147367b9caa22"}')
            (folder/'execution-receipt.json').write_text('{"status":"executed"}')
            (folder/'evidence.png').write_bytes(b'evidence')
            (folder/'ux-judge-result.json').write_text(json.dumps(
                {'case_id':'HEALTH-38f5d2faf7b90facd6f147367b9caa22',
                 'results':[{'item_id':'UX-H-03','verdict':'fail'}]}))
            final = {'case_id':'HEALTH-38f5d2faf7b90facd6f147367b9caa22',
                     'post_judgment_review':True,
                     'results':[{'item_id':'UX-H-03','verdict':'pass'}],
                     'execution_review':{'items':[{'item_id':'UX-H-03','decision':'false_positive',
                                               'reason':'Evidence shows no issue','evidence':['evidence.png']}]}}
            (folder/'result.json').write_text(json.dumps(final))
            sync_case(folder, 'judging')
            self.assertEqual(sync_case(folder)['status'], 'passed')
            result = json.loads((folder/'result.json').read_text(encoding='utf-8'))
            self.assertNotIn('contract', result)
