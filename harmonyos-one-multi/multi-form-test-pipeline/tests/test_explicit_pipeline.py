import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

from assets.hypium.hypium_lib import HypiumCaseRunner
from assets.hypium.generate_case_script import check_script
from assets.hypium.scenario_coverage_lint import lint_run


def plan():
    return {"caseId":"DEMO", "evidence_schema":"ux-judge.evidence/v1",
            "capturePoints":[{"id":"top","description":"before scroll"},{"id":"after","description":"after scroll"}],
            "detectionItems":[{"itemId":"UX-H-02","evidence":{"before_scroll":["top"],"after_scroll":["after"]}}]}


class ExplicitPipelineTests(unittest.TestCase):
    def test_generator_rejects_unbound_capture_call(self):
        with self.assertRaisesRegex(ValueError,"capture_id"):
            check_script("def verify_preconditions(): assert True\ndef navigate(): pass\ndef scenarios(): runner.capture('arbitrary')\n")

    def test_lint_uses_ids_instead_of_filenames(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/"cases"/"DEMO"
            root.mkdir(parents=True)
            case=plan()
            case["title"]="滑动查看键盘弹窗"
            (root/"case.json").write_text(json.dumps(case),encoding="utf-8")
            script="runner.capture('completely_arbitrary',capture_id='top')\nrunner.capture('another',capture_id='after')"
            (root/"hypium_script.py").write_text(script,encoding="utf-8")
            result=lint_run(tmp)
            self.assertFalse(any(x["intent"] in {"keyboard","scroll_action","popup","invalid_capture_call","invalid_evidence_reference","invalid_capture_plan"} for x in result["violations"]))
            (root/"hypium_script.py").write_text("runner.capture('arbitrary')",encoding="utf-8")
            self.assertTrue(any(x["intent"]=="invalid_capture_call" for x in lint_run(tmp)["violations"]))

    @unittest.skipUnless(os.environ.get("UX_JUDGE_ROOT"),"Set UX_JUDGE_ROOT for cross-repository contract test")
    def test_runner_output_passes_external_preflight(self):
        ux=Path(os.environ["UX_JUDGE_ROOT"])
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/"case.json").write_text(json.dumps(plan()),encoding="utf-8")
            runner=HypiumCaseRunner.__new__(HypiumCaseRunner)
            runner.case_dir=tmp
            runner.shot_dir=str(root/"shots")
            runner.tree_dir=str(root/"trees")
            Path(runner.shot_dir).mkdir()
            Path(runner.tree_dir).mkdir()
            runner.captures_file=str(root/"captures.json")
            runner.captures=[]
            runner._seq=0
            runner.auto_ensure_app_alive=False
            runner.driver=Mock()
            from PIL import Image
            runner.driver.capture_screen.side_effect=lambda path,**kw: Image.new("RGB",(20,30),"white").save(path)
            runner.driver.UiTree.dump_to_file.side_effect=lambda path: Path(path).write_text('{"attributes":{"type":"Column"}}',encoding="utf-8")
            runner.device_state=Mock(return_value={"orientation":"portrait"})
            runner.capture("01_initial",capture_id="top")
            runner.capture("02_initial",capture_id="after")
            cmd=[sys.executable,str(ux/"assets/hypium/llm_judge.py"),"--case-dir",tmp,"--check-input"]
            valid=subprocess.run(cmd,capture_output=True,text=True,encoding="utf-8")
            self.assertEqual(valid.returncode,0,valid.stderr)
            self.assertTrue(json.loads(valid.stdout)["valid"])
            self.assertFalse((root/"result.json").exists())
            spec=importlib.util.spec_from_file_location("external_explicit_judge", ux/"assets/hypium/llm_judge.py")
            module=importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            fake=Mock(model="offline-test")
            fake.snapshot_usage.side_effect=[{},{}]
            with patch.object(module,"judge_item",return_value={"item_id":"UX-H-02","verdict":"pass","reason":"offline contract test"}) as called, patch.object(module,"needs_rejudge",return_value=False):
                module.judge_case(tmp,fake,resume=False,det_skip=False)
            self.assertEqual([c["capture_id"] for c in called.call_args.args[2]["_explicit_captures"]],["top","after"])
            from assets.hypium.ux_result_import import import_result
            result=import_result(root,root/"result.json")
            self.assertEqual(result["case_id"],"DEMO")
            self.assertEqual(result["total"],1)
            prior=(root/"result.json").read_bytes()
            (root/"shots"/"02_initial.jpeg").unlink()
            invalid=subprocess.run(cmd,capture_output=True,text=True,encoding="utf-8")
            self.assertNotEqual(invalid.returncode,0)
            self.assertIn("missing screenshot",invalid.stderr)
            self.assertEqual((root/"result.json").read_bytes(),prior)
