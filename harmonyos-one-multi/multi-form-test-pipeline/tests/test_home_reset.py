import unittest
from unittest.mock import Mock, patch
from assets.hypium.hypium_lib import HypiumCaseRunner

class ResetToHomeTests(unittest.TestCase):
    def runner(self, matches):
        r = HypiumCaseRunner.__new__(HypiumCaseRunner)
        r.device_sn = "device"
        r.app_package = "test.bundle"
        r.driver = Mock()
        r.require_visible = Mock(side_effect=matches)
        r.start_app = Mock(return_value=True)
        r.press_back = Mock()
        return r

    @patch("assets.hypium.hypium_lib.subprocess.run")
    def test_cold_starts_even_when_home_is_visible(self, run):
        run.return_value = Mock(returncode=0, stdout="success", stderr="")
        r = self.runner([object()])
        self.assertTrue(r.reset_to_home(home_anchor_key="home"))
        self.assertEqual(run.call_args.args[0], ["hdc", "-t", "device", "shell", "aa", "force-stop", "test.bundle"])
        r.start_app.assert_called_once_with()
        r.press_back.assert_not_called()

    @patch("assets.hypium.hypium_lib.subprocess.run")
    def test_retries_once_after_missing_anchor(self, run):
        run.return_value = Mock(returncode=0, stdout="success", stderr="")
        r = self.runner([None, object()])
        self.assertTrue(r.reset_to_home(home_anchor_text="首页", anchor_timeout=0))
        self.assertEqual(run.call_count, 2)
        self.assertEqual(r.start_app.call_count, 2)
        r.press_back.assert_not_called()

    @patch("assets.hypium.hypium_lib.subprocess.run")
    def test_fails_closed_after_two_attempts(self, run):
        run.return_value = Mock(returncode=0, stdout="success", stderr="")
        r = self.runner([None, None])
        self.assertFalse(r.reset_to_home(home_anchor_key="home", anchor_timeout=0))
        self.assertEqual(run.call_count, 2)

    @patch("assets.hypium.hypium_lib.subprocess.run")
    def test_stop_failure_never_launches(self, run):
        run.return_value = Mock(returncode=1, stdout="error", stderr="")
        r = self.runner([])
        self.assertFalse(r.reset_to_home(home_anchor_key="home"))
        r.start_app.assert_not_called()

    def test_requires_one_anchor(self):
        r = self.runner([])
        with self.assertRaises(ValueError):
            r.reset_to_home()
        with self.assertRaises(ValueError):
            r.reset_to_home(home_anchor_key="x", home_anchor_text="y")

class RuntimeAnchorEvidenceTests(unittest.TestCase):
    def test_restart_records_current_evidence_and_discards_stale_receipt(self):
        import json
        from pathlib import Path
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            r=HypiumCaseRunner.__new__(HypiumCaseRunner)
            r.case_dir=tmp
            r.device_sn="device"
            r.reset_to_home=Mock(return_value=True)
            r.dump_tree=Mock(return_value={"attributes":{"type":"Column","bounds":"[0,0][100,100]"},"children":[{"attributes":{"key":"home","bounds":"[0,0][20,20]","visible":True}}]})
            r.driver=Mock()
            r.driver.capture_screen.side_effect=lambda path,**kw: Path(path).write_bytes(b"screenshot")
            self.assertTrue(r.restart_to_anchor(anchor_key="home"))
            r.reset_to_home.assert_called_once()
            record=json.loads(Path(tmp,"start-anchor.json").read_text(encoding="utf-8"))
            self.assertTrue(record["unique"])
            self.assertEqual(record["anchor"],{"key":"home"})
            for field in ["screenshot","layout_tree"]:
                self.assertTrue(Path(tmp,record[field]).is_file())
            r.reset_to_home.return_value=False
            self.assertFalse(r.restart_to_anchor(anchor_key="home"))
            self.assertFalse(Path(tmp,"start-anchor.json").exists())

    def test_duplicate_anchor_cannot_create_verified_receipt(self):
        from pathlib import Path
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            r=HypiumCaseRunner.__new__(HypiumCaseRunner)
            r.case_dir=tmp
            r.reset_to_home=Mock(return_value=True)
            child={"attributes":{"key":"home","bounds":"[0,0][20,20]"}}
            r.dump_tree=Mock(return_value={"attributes":{"bounds":"[0,0][100,100]"},"children":[child,child]})
            with self.assertRaises(RuntimeError):
                r.restart_to_anchor(anchor_key="home")
            self.assertFalse(Path(tmp,"start-anchor.json").exists())

if __name__ == "__main__":
    unittest.main()
