import ast
import json
import importlib.util
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

LIB = Path("assets/hypium").resolve()
sys.path.insert(0, str(LIB))
from generate_case_script import render, check_script

class GeneratorTests(unittest.TestCase):
    def case(self):
        return dict(caseId='case"1', title="登录页检查", page="Login.ets", preconditions=dict(firstLaunch=False, loginState="anonymous", availableStartAnchors=["home"], startAnchor=dict(type="home", key="home")), test_steps=[dict(action="点击我的后进入登录页", checkpoint="登录按钮可见")], evidence_schema="ux-judge.evidence/v1", capturePoints=[dict(id="top", description="页面首屏")], detectionItems=[dict(itemId="UX-H-01", evidence=dict(page_top=["top"]))])

    def test_comments_and_safe_pending_guard(self):
        source = render(self.case(), dict(package="test.bundle", ability="PhoneAbility"), "device", LIB)
        self.assertIn("# 步骤1：", source)
        self.assertIn("登录按钮可见", source)
        self.assertIn("从已验证的起始锚点", source)
        ast.parse(source)
        with self.assertRaisesRegex(ValueError, "AI尚未填写"):
            check_script(source)
        with tempfile.TemporaryDirectory() as root:
            p=Path(root)/"script.py"
            p.write_text(source, encoding="utf-8")
            run=subprocess.run([sys.executable, "-X", "utf8", str(p)], capture_output=True)
            self.assertNotEqual(run.returncode, 0)
            self.assertIn("模板尚未填完".encode(), run.stderr)
            self.assertNotIn(b"ModuleNotFoundError", run.stderr)

    def test_filled_script_passes_static_check(self):
        source=render(self.case(), dict(package="test.bundle", ability="PhoneAbility"), "device", LIB)
        tree=ast.parse(source)
        class Fill(ast.NodeTransformer):
            def visit_Raise(self, node):
                if isinstance(node.exc, ast.Call) and isinstance(node.exc.func, ast.Name) and node.exc.func.id=="NotImplementedError":
                    if 'verify_target' in str(node.exc.args[0].value):
                        return ast.parse("runner.require_visible({'text': '登录按钮'})").body[0]
                    return ast.parse("runner.capture('01_initial', capture_id='top')").body[0]
                return node
        source=ast.unparse(ast.fix_missing_locations(Fill().visit(tree)))
        check_script(source)

    def test_missing_metadata_rejected(self):
        with self.assertRaises(ValueError):
            render(self.case(), {}, "device", LIB)

    def test_cli_generates_once_and_preserves_existing_script(self):
        with tempfile.TemporaryDirectory() as root:
            case_dir=Path(root)/"case1"
            case_dir.mkdir()
            (case_dir/"case.json").write_text(json.dumps(self.case(), ensure_ascii=False), encoding="utf-8")
            meta=Path(root)/"app-meta.json"
            meta.write_text(json.dumps(dict(package="test.bundle", ability="PhoneAbility")), encoding="utf-8")
            command=[sys.executable, str(LIB/"generate_case_script.py"), "--case-dir", str(case_dir), "--meta", str(meta), "--sn", "device"]
            first=subprocess.run(command, capture_output=True)
            self.assertEqual(first.returncode, 0, first.stderr)
            target=case_dir/"hypium_script.py"
            before=target.read_bytes()
            second=subprocess.run(command, capture_output=True)
            self.assertNotEqual(second.returncode, 0)
            self.assertEqual(target.read_bytes(), before)
            checked=subprocess.run([sys.executable,str(LIB/"generate_case_script.py"),"--check",str(target)],capture_output=True)
            self.assertNotEqual(checked.returncode,0)

    def test_noop_business_functions_are_rejected(self):
        with self.assertRaisesRegex(ValueError,"不能空实现"):
            check_script("def verify_preconditions(): pass\ndef navigate(): pass\ndef scenarios(): pass\n")
        with self.assertRaisesRegex(ValueError,"capture"):
            check_script("def verify_preconditions(): assert True\ndef navigate(): pass\ndef scenarios(): runner.click('anything')\n")
