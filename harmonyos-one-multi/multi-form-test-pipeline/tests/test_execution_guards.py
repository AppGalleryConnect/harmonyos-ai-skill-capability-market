import unittest
from unittest.mock import Mock
from assets.hypium.hypium_lib import HypiumCaseRunner, require_visible_node


def node(key="", text="", bounds="[0,0][100,100]", children=None, **attrs):
    return dict(attributes=dict(key=key, text=text, bounds=bounds, **attrs), children=children or [])

class GuardTests(unittest.TestCase):
    def test_unique_visible_anchor_not_hidden_or_offscreen(self):
        root=node(children=[node("home"), node("home", visible="false"), node("home", bounds="[0,101][20,120]")])
        self.assertEqual(require_visible_node(root, {"key":"home"})["attributes"]["key"], "home")
        root["children"].append(node("home"))
        with self.assertRaises(RuntimeError):
            require_visible_node(root, {"key":"home"})

    def test_hidden_parent_excludes_descendants(self):
        root=node(children=[node(visible=False, children=[node("home")])])
        with self.assertRaises(RuntimeError):
            require_visible_node(root, {"key":"home"})

    def test_scope_does_not_match_underlying_text(self):
        root=node(children=[node(text="去登录"), node("dialog",children=[node(text="同意")])])
        with self.assertRaises(RuntimeError):
            require_visible_node(root, {"text":"去登录"}, {"key":"dialog"})
        self.assertEqual(require_visible_node(root,{"text":"同意"},{"key":"dialog"})["attributes"]["text"],"同意")

    def test_business_condition_stops_on_false(self):
        runner=HypiumCaseRunner.__new__(HypiumCaseRunner)
        runner.dump_tree=Mock(return_value=node("today"))
        self.assertTrue(runner.require_condition("今天已选中", lambda root: root["attributes"]["key"]=="today"))
        with self.assertRaisesRegex(RuntimeError, "PRECONDITION_FAILED"):
            runner.require_condition("添加入口可用",lambda root: False)

    def test_scoped_click_rejects_ambiguous_global_locator(self):
        runner=HypiumCaseRunner.__new__(HypiumCaseRunner)
        runner.dump_tree=Mock(return_value=node(children=[node(text="同意"),node("dialog",children=[node(text="同意")])]))
        runner.click=Mock()
        with self.assertRaises(RuntimeError):
            runner.click_in_scope({"key":"dialog"},{"text":"同意"})
        runner.click.assert_not_called()


class CaptureReferenceTests(unittest.TestCase):
    def test_capture_plan_and_collision_guards(self):
        import json
        import os
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as tmp:
            runner=HypiumCaseRunner.__new__(HypiumCaseRunner)
            runner.auto_ensure_app_alive=False
            runner._seq=0
            runner.case_dir=tmp
            runner.shot_dir=tmp
            runner.tree_dir=tmp
            runner.captures_file=os.path.join(tmp, "captures.json")
            runner.captures=[]
            runner.driver=Mock()
            runner.driver.capture_screen.side_effect=lambda path, **kw: Path(path).write_bytes(b"image")
            runner.driver.UiTree.dump_to_file.side_effect=lambda path: Path(path).write_text('{"children": []}', encoding="utf-8")
            runner.device_state=Mock(return_value={"orientation":"portrait"})
            plan={"evidence_schema":"ux-judge.evidence/v1", "capturePoints":[{"id":i,"description":i} for i in ["top","after","other"]]}
            Path(tmp,"case.json").write_text(json.dumps(plan),encoding="utf-8")
            with self.assertRaises(TypeError):
                runner.capture("initial")
            with self.assertRaisesRegex(ValueError,"Undeclared"):
                runner.capture("initial",capture_id="unknown")
            runner.driver.capture_screen.assert_not_called()
            first=runner.capture("01_initial",capture_id="top")
            second=runner.capture("02_initial",capture_id="after")
            self.assertEqual(first["capture_id"],"top")
            self.assertNotIn("tag",first)
            self.assertEqual(second["screenshot"],"02_initial.jpeg")
            with self.assertRaisesRegex(ValueError,"Duplicate capture_id"):
                runner.capture("third",capture_id="top")
            with self.assertRaisesRegex(ValueError,"overwrite"):
                runner.capture("02_initial",capture_id="other")
            saved=json.loads(Path(runner.captures_file).read_text(encoding="utf-8"))
            self.assertEqual([r["capture_id"] for r in saved],["top","after"])
            runner._capture_diagnostic("login_wall_fail")
            self.assertEqual(len(runner.captures),2)


class SharedRuntimePolicyTests(unittest.TestCase):
    def test_onemulti_keeps_phone_rotation_policy(self):
        runner = HypiumCaseRunner.__new__(HypiumCaseRunner)
        runner._device_class = Mock(return_value="phone")
        self.assertFalse(runner._rotation_allowed("ROTATION_90"))
        self.assertEqual(runner._rotation_failure[0], "form_unreachable")

    def test_device_registry_is_still_supplied_by_adapter(self):
        from assets.hypium import hypium_lib
        from unittest.mock import patch
        with patch.object(hypium_lib._runtime, "load_fold_cmd_config", return_value=("service", {})) as load:
            self.assertEqual(hypium_lib.load_fold_cmd_config("chosen"), ("service", {}))
        self.assertEqual(load.call_args.args, ("chosen",))
        registry = load.call_args.kwargs["registry_path"]
        self.assertEqual(registry.name, "device-registry.json")
        self.assertEqual(registry.parent.name, "references")
