import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("selected_judge", ROOT / "assets/hypium/llm_judge.py")
judge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(judge)


class SelectedUpstreamFixTests(unittest.TestCase):
    def test_valid_explicit_references_accept_arbitrary_capture_ids(self):
        answer = {"verdict": "fail", "issues": [{"capture_id": "focused-email", "screenshot": "screenshots/a.png"}]}
        judge.audit_capture_references(answer, [{"capture_id": "focused-email", "screenshot": "screenshots/a.png"}])
        self.assertNotIn("audit_warning", answer)

    def test_foreign_reference_warns_without_changing_verdict(self):
        answer = {"verdict": "pass", "reason": "正常 100px", "checks": [{"capture_id": "other-item"}], "audit_warning": "existing"}
        judge.audit_capture_references(answer, [{"capture_id": "selected"}])
        self.assertEqual(answer["verdict"], "pass")
        self.assertIn("existing", answer["audit_warning"])
        self.assertTrue(judge.needs_rejudge(answer))

    def test_capture_id_cannot_be_used_as_screenshot_path(self):
        answer = {"issues": [{"screenshot": "focused-email"}]}
        judge.audit_capture_references(answer, [{"capture_id": "focused-email", "screenshot": "screenshots/a.png"}])
        self.assertIn("invalid_capture_reference", answer["audit_warning"])

    def test_free_text_and_empty_references_are_not_guessed(self):
        answer = {"checks": [{"evidence": "initial screenshot", "screenshot": ""}]}
        judge.audit_capture_references(answer, [])
        self.assertNotIn("audit_warning", answer)

    def test_missing_density_does_not_invent_conversion(self):
        text = judge.unit_context_block([])
        self.assertIn("禁止根据机型", text)
        self.assertIn("返回 skip", text)
        measured = judge.unit_context_block([{"device_state": {"density": 320}}])
        self.assertIn("px = vp × 320/160", measured)
        self.assertNotIn("禁止根据机型", measured)

    def test_postprocess_audits_actual_selected_evidence(self):
        import json
        import tempfile
        from PIL import Image
        with tempfile.TemporaryDirectory() as tmp:
            Image.new("RGB", (20, 40)).save(Path(tmp) / "shot.png")
            selected = [{"capture_id": "top", "screenshot": "shot.png"}]
            item = {"id": "UX-H-06", "prompt": "test", "_explicit_captures": selected}
            # v2.2.4：回答审计链在 ingest 侧（_postprocess_answer）——引用清单外
            # 截图（foreign.png）必须被 invalid_capture_reference 拦下
            result = judge._postprocess_answer({
                "verdict": "fail", "reason": "遮挡 20px",
                "issues": [{"screenshot": "foreign.png"}],
                "checks": [{"verdict": "fail", "evidence": "20px"}],
            }, item, item, selected + [{"capture_id": "foreign", "screenshot": "foreign.png"}])
            self.assertIn("invalid_capture_reference", result["audit_warning"])
            self.assertTrue(judge.needs_rejudge(result))
            self.assertEqual(result["screenshots_used"], ["shot.png"])

    def test_existing_paths_from_different_frames_cannot_be_paired(self):
        captures = [
            {"capture_id": "a", "screenshot": "a.png", "layout_tree": "a.json"},
            {"capture_id": "b", "screenshot": "b.png", "layout_tree": "b.json"},
        ]
        for refs in [
            {"capture_id": "a", "screenshot": "b.png"},
            {"screenshot": "a.png", "layout_tree": "b.json"},
            {"capture_id": "a", "layout_tree": "b.json"},
        ]:
            with self.subTest(refs=refs):
                answer = {"verdict": "fail", "checks": [refs]}
                judge.audit_capture_references(answer, captures)
                self.assertEqual(answer["invalid_capture_references"][0]["field"], "capture_pair")
        answer = {"issues": [dict(captures[0])]}
        judge.audit_capture_references(answer, captures)
        self.assertNotIn("audit_warning", answer)

    def test_scroll_series_still_requires_original_area_threshold(self):
        prompt = (ROOT / "assets/hypium/prompts/UX-H-02.md").read_text(encoding="utf-8")
        self.assertIn("不超过屏高 50% 判 fail", prompt)
        self.assertNotIn("不得判 fail，pass", prompt)
