import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location("hypium_runtime", Path(__file__).resolve().parents[1] / "scripts/hypium_runtime.py")
runtime = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runtime)

class RuntimeTests(unittest.TestCase):
    def test_unique_visible_and_hidden_ancestor(self):
        node = {"attributes": {"key": "home", "bounds": "[1,1][20,20]"}}
        root = {"attributes": {"bounds": "[0,0][100,100]"}, "children": [node]}
        self.assertIs(runtime.require_visible_node(root, {"key": "home"}), node)
        root["children"].append(node)
        with self.assertRaises(RuntimeError): runtime.require_visible_node(root, {"key": "home"})
        root["children"] = [{"attributes": {"visible": False}, "children": [node]}]
        with self.assertRaises(RuntimeError): runtime.require_visible_node(root, {"key": "home"})

    def test_pair_success_overwrite_and_partial_failure(self):
        with tempfile.TemporaryDirectory() as tmp:
            shot, tree = Path(tmp)/"s.jpeg", Path(tmp)/"t.json"
            driver = Mock()
            driver.capture_screen.side_effect = lambda path, **kw: Path(path).write_bytes(b"image")
            driver.UiTree.dump_to_file.side_effect = lambda path: Path(path).write_text('{"children": []}', encoding="utf-8")
            runtime.capture_pair(driver, shot, tree)
            with self.assertRaises(FileExistsError): runtime.capture_pair(driver, shot, tree)
            self.assertEqual(driver.capture_screen.call_count, 1)
            shot.unlink(); tree.unlink()
            driver.UiTree.dump_to_file.side_effect = lambda path: Path(path).write_text("invalid", encoding="utf-8")
            with self.assertRaises(ValueError): runtime.capture_pair(driver, shot, tree)
            self.assertFalse(shot.exists()); self.assertFalse(tree.exists())

    def test_screen_operations_use_explicit_sn_and_propagate_errors(self):
        with tempfile.TemporaryDirectory() as tmp:
            ops = runtime.HypiumOperations(Mock(), tmp, device_sn="selected-sn")
            with patch.object(runtime._screen, "set_screen_always_on", return_value={"always_on": True}) as prepare:
                self.assertTrue(ops.set_screen_always_on()["always_on"])
                prepare.assert_called_once_with("selected-sn")
            with patch.object(runtime._screen, "ensure_screen_awake", side_effect=RuntimeError("SCREEN_LOCKED")) as ensure:
                with self.assertRaisesRegex(RuntimeError, "SCREEN_LOCKED"):
                    ops.wake_device()
                ensure.assert_called_once_with("selected-sn")
            with patch.object(runtime._screen, "wake_and_unlock", return_value={"unlocked": True, "attempts": 1}) as unlock:
                receipt = ops.wake_and_unlock()
                self.assertTrue(receipt["unlocked"])
                unlock.assert_called_once_with("selected-sn")

    def test_caller_driver_is_used_and_errors_propagate(self):
        with tempfile.TemporaryDirectory() as tmp:
            driver = Mock()
            ops = runtime.HypiumOperations(driver, tmp)
            ops.input_text("selector", "value")
            driver.input_text.assert_called_once_with("selector", "value")
            driver.click.side_effect = RuntimeError("offline")
            with self.assertRaisesRegex(RuntimeError, "offline"): ops.click("selector")

if __name__ == "__main__": unittest.main()
