import importlib.util
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
spec = importlib.util.spec_from_file_location("case_template", ROOT / "assets/case_template.py")
template = importlib.util.module_from_spec(spec)
spec.loader.exec_module(template)


class TemplateTests(unittest.TestCase):
    def test_filled_case_restarts_then_navigates_and_captures_pair(self):
        driver = Mock()
        driver.capture_screen.side_effect = lambda path, **kw: Path(path).write_bytes(b"image")
        driver.UiTree.dump_to_file.side_effect = lambda path: Path(path).write_text('{"children": []}', encoding="utf-8")
        events = []
        with tempfile.TemporaryDirectory() as tmp, \
             patch.object(template.HypiumOperations, "restart_to_anchor", side_effect=lambda **kw: events.append("restart") or True), \
             patch.object(template, "verify_preconditions", side_effect=lambda ops: events.append("preconditions")), \
             patch.object(template, "navigate", side_effect=lambda ops: events.append("navigate")), \
             patch.object(template, "scenarios", side_effect=lambda ops, capture: capture("01_target")):
            template.run_case(driver, tmp, device_sn="selected", app_package="app", app_ability="Main", start_anchor={"key": "home"})
            self.assertEqual(events, ["restart", "preconditions", "navigate"])
            self.assertTrue((Path(tmp) / "01_target.jpeg").is_file())
            self.assertTrue((Path(tmp) / "01_target.json").is_file())
            driver.close.assert_not_called()  # Caller owns connection lifetime.

    def test_anchor_failure_stops_before_business_actions(self):
        with tempfile.TemporaryDirectory() as tmp, \
             patch.object(template.HypiumOperations, "restart_to_anchor", return_value=False), \
             patch.object(template, "navigate") as nav:
            with self.assertRaisesRegex(RuntimeError, "start anchor"):
                template.run_case(Mock(), tmp, device_sn="selected", app_package="app", app_ability="Main", start_anchor={"text": "Home"})
            nav.assert_not_called()


if __name__ == "__main__":
    unittest.main()
