import ast
import json
import os
from pathlib import Path
import tempfile
import unittest
import sys
from unittest.mock import patch
from assets.hypium import execution_plan
from types import SimpleNamespace

class HomeAnchorReceiptTests(unittest.TestCase):
    def test_declared_anchor_without_batch_receipt_and_failure_guards(self):
        source = Path("assets/hypium/script_template.py").read_text(encoding="utf-8")
        function = next(n for n in ast.parse(source).body if isinstance(n, ast.FunctionDef) and n.name == "load_start_anchor")
        with tempfile.TemporaryDirectory() as root:
            case = Path(root) / "cases" / "case1"
            case.mkdir(parents=True)
            pre = dict(firstLaunch=False, loginState="any", startAnchor=dict(type="home", key="home"), availableStartAnchors=["home"])
            prep = dict(status="passed")
            plan = dict(requires_state_observation=False, cases=[dict(caseId="case1", preconditions=pre)])
            (case / "case.json").write_text(json.dumps(dict(caseId="case1", preconditions=pre)), encoding="utf-8")
            scope = dict(os=os, json=json, CASE_DIR=str(case), runner=SimpleNamespace(device_sn="dev"))
            exec(compile(ast.Module(body=[function], type_ignores=[]), "template", "exec"), scope)
            def load():
                (Path(root) / "00-environment-prep.json").write_text(json.dumps(prep), encoding="utf-8")
                (Path(root) / "execution-plan.json").write_text(json.dumps(plan), encoding="utf-8")
                with patch.dict(sys.modules, {"execution_plan": execution_plan}):
                    return scope["load_start_anchor"]()
            self.assertEqual(load(), ("home", None))
            self.assertNotIn("start_checks", plan)
            prep["status"] = "failed"
            with self.assertRaisesRegex(RuntimeError,"环境准备"):
                load()
            prep["status"] = "passed"
            plan["cases"] = []
            with self.assertRaisesRegex(RuntimeError,"执行计划"):
                load()
            plan["cases"] = [dict(caseId="case1",preconditions=pre)]
            plan["requires_state_observation"] = True
            with self.assertRaises(RuntimeError):
                load()
