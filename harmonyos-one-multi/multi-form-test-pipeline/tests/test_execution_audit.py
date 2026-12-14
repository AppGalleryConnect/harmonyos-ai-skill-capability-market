import json
import os
from pathlib import Path
import tempfile
import unittest
from assets.hypium.execution_audit import audit

class AuditTests(unittest.TestCase):
    def test_missing_execution_and_missing_judgment_never_complete(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            def write(path,data):
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(json.dumps(data),encoding="utf-8")
            write(root/"execution-plan.json",dict(requires_state_observation=False,cases=[dict(caseId="one"),dict(caseId="two")]))
            for cid in ("one","two"):
                folder=root/"cases"/cid
                write(folder/"case.json",dict(caseId=cid,detectionItems=["UX-H-01","UX-H-02"]))
            self.assertFalse(audit(root)["complete"])
            folder=root/"cases"/"one"
            write(folder/"execution-receipt.json",dict(status="executed",capture_count=1))
            write(folder/"captures.json",[dict(screenshot="shot.png",layout_tree="tree.json")])
            (folder/"shot.png").write_bytes(b"image")
            write(folder/"tree.json",{})
            write(folder/"result.json",dict(results=[dict(item_id="UX-H-01",verdict="pass")]))
            self.assertIn("缺少有效判定项",audit(root)["cases"][0]["problems"][0])
            for cid in ("one","two"):
                folder=root/"cases"/cid
                write(folder/"execution-receipt.json",dict(status="executed",capture_count=1))
                write(folder/"captures.json",[dict(screenshot="shot.png",layout_tree="tree.json")])
                (folder/"shot.png").write_bytes(b"image")
                write(folder/"tree.json",{})
                write(folder/"result.json",dict(results=[dict(item_id="UX-H-01",verdict="pass"),dict(item_id="UX-H-02",verdict="fail")]))
                os.utime(folder/"result.json",ns=(2000000000000000000,2000000000000000000))
            self.assertTrue(audit(root)["complete"])
            result_path=root/"cases"/"two"/"result.json"
            os.utime(result_path,ns=(1,1))
            self.assertIn("早于本轮",audit(root)["cases"][1]["problems"][0])
            os.utime(result_path,ns=(2000000000000000000,2000000000000000000))
            data=json.loads(result_path.read_text())
            data["results"][0]["interrupted"]=True
            write(result_path,data)
            self.assertFalse(audit(root)["complete"])
            data["results"][0]["interrupted"]=False
            write(result_path,data)
            os.utime(result_path,ns=(2000000000000000000,2000000000000000000))
            (root/"cases"/"two"/"shot.png").unlink()
            self.assertFalse(audit(root)["complete"])

    def test_blocked_not_complete(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); folder=root/"cases"/"blocked";folder.mkdir(parents=True)
            for path,data in [(root/"execution-plan.json",dict(requires_state_observation=False,cases=[dict(caseId="blocked")])),(folder/"case.json",dict(caseId="blocked")),(folder/"execution-receipt.json",dict(status="blocked",reason="device offline"))]:
                path.write_text(json.dumps(data),encoding="utf-8")
            result=audit(root)
            self.assertFalse(result["complete"])
            self.assertEqual(result["cases"][0]["status"],"blocked")

    def test_report_sees_missing_planned_case_even_without_result(self):
        from assets.hypium.llm_judge import collect_run_report
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/"cases").mkdir()
            (root/"execution-plan.json").write_text(json.dumps(dict(requires_state_observation=False,cases=[dict(caseId="forgotten")])),encoding="utf-8")
            report=collect_run_report(str(root),"offline-test")
            self.assertFalse(report["execution_complete"])
            self.assertEqual(report["pending_execution_cases"],1)
            self.assertEqual(report["execution_audit"]["planned"],1)

    def test_explicit_skip_with_matching_result_is_closed_not_pass(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);folder=root/'cases/A';folder.mkdir(parents=True)
            for path,data in [(root/'execution-plan.json',dict(requires_state_observation=False,cases=[dict(caseId='A')])),(folder/'case.json',dict(caseId='A')),(folder/'execution-receipt.json',dict(status='skipped',reason='data insufficient')),(folder/'result.json',dict(execution_status='not_executed_gated',reason='data insufficient'))]:
                path.write_text(json.dumps(data),encoding='utf-8')
            result=audit(root)
            self.assertTrue(result['complete'])
            self.assertEqual(result['cases'][0]['status'],'skipped')
            self.assertEqual(result['completed'],1)
