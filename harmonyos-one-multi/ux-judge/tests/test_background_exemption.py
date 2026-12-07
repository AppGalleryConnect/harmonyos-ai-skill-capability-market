import importlib.util
import json
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "background_judge", ROOT / "assets/hypium/llm_judge.py")
judge = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(judge)


class BackgroundExemptionTests(unittest.TestCase):
    def test_near_full_screen_image_marker_is_rule_scoped(self):
        tree = {
            "attributes": {"type": "Root", "bounds": "[0,0][1000,2000]"},
            "children": [{"attributes": {
                "type": "Image", "bounds": "[50,100][950,1900]"}}],
        }
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "tree.json"
            path.write_text(json.dumps(tree), encoding="utf-8")

            marked = judge.compact_layout_tree(str(path), mark_background_candidates=True)
            unmarked = judge.compact_layout_tree(str(path))

        image = next(node for node in marked if node.get("type") == "Image")
        self.assertIn("bg_candidate", image)
        self.assertNotIn("bg_candidate", next(node for node in unmarked if node.get("type") == "Image"))

    def test_small_image_is_not_marked(self):
        self.assertIsNone(judge._bg_candidate_marker("[100,100][800,1800]", 1000, 2000))

    def test_complete_evidence_can_be_split_across_reason_and_checks(self):
        answer = {
            "verdict": "pass",
            "reason": "装饰背景图符合条件，予以豁免。",
            "checks": [{"evidence": "bounds [0,0][1000,1800]，屏占比 90%；z 序最底层、无交互；"
                                    "前景内容层完整，且该图不是展示主体。"}],
        }
        self.assertEqual(judge._bg_exempt_ungrounded_hits(answer), [])

    def test_missing_evidence_is_audited_and_rejudged_even_with_numbers(self):
        answer = {"verdict": "pass", "reason": "背景图 90% 高度，作为背景豁免。", "checks": []}
        hits = judge._bg_exempt_ungrounded_hits(answer)
        self.assertTrue(hits)
        self.assertTrue(judge.needs_rejudge({
            "verdict": "pass", "reason": answer["reason"],
            "audit_warning": "bg_exempt_ungrounded",
        }))

    def test_content_image_cannot_be_exempted(self):
        answer = {"verdict": "pass", "reason": "海报作为背景图豁免。", "checks": []}
        hits = judge._bg_exempt_ungrounded_hits(answer)
        self.assertTrue(any("content-image" in hit for hit in hits))

    def test_explicit_non_exemption_is_not_reported_as_conflict(self):
        answer = {"verdict": "pass", "reason": "海报不应豁免，应按内容图检查。", "checks": []}
        self.assertEqual(judge._bg_exempt_ungrounded_hits(answer), [])

    def test_fail_verdict_is_not_audited_for_exemption(self):
        answer = {"verdict": "fail", "reason": "海报作为背景图豁免。", "checks": []}
        self.assertEqual(judge._bg_exempt_ungrounded_hits(answer), [])

    def test_tree_marking_and_audit_are_scoped_to_h03(self):
        from PIL import Image

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            Image.new("RGB", (100, 200), "white").save(root / "shot.png")
            (root / "tree.json").write_text(json.dumps({
                "attributes": {"type": "Root", "bounds": "[0,0][1000,2000]"},
                "children": [{"attributes": {"type": "Image", "bounds": "[0,0][1000,1800]"}}],
            }), encoding="utf-8")
            captures = [{"capture_id": "top", "screenshot": "shot.png", "layout_tree": "tree.json"}]
            library = {i["id"]: i for i in json.loads(
                Path(judge.DEFAULT_PROMPTS_FILE).read_text(encoding="utf-8"))["items"]}
            (root / "case.json").write_text(json.dumps({
                "caseId": "C", "evidence_schema": "ux-judge.evidence/v1",
                "capturePoints": [{"id": "top", "description": "top"}],
                "detectionItems": [
                    {"itemId": iid,
                     "evidence": {r["role"]: ["top"] for r in library[iid]["evidenceRequirements"]}}
                    for iid in ("UX-H-03", "UX-H-06")]}), encoding="utf-8")
            (root / "captures.json").write_text(json.dumps(captures), encoding="utf-8")
            # v2.2.4：bg_candidate 标记发生在 emit 组包的布局树文本；豁免审计在 ingest 侧
            jobs = judge.emit_case_jobs(str(root), det_skip=False)
            by_id = {j["item_id"]: j for j in jobs["items"]}
            self.assertIn("bg_candidate", by_id["UX-H-03"]["layout_tree_text"])
            self.assertNotIn("bg_candidate", by_id["UX-H-06"]["layout_tree_text"])
            for item_id in ("UX-H-03", "UX-H-06"):
                item = {"id": item_id, "prompt": "test", "_explicit_captures": captures}
                result = judge._postprocess_answer({
                    "verdict": "pass", "reason": "海报高度90%，按背景豁免。",
                    "checks": [{"intent": "图片高度", "verdict": "pass", "evidence": "90%"}],
                }, item, item, captures)
                self.assertEqual("bg_exempt_ungrounded" in result, item_id == "UX-H-03")


if __name__ == "__main__":
    unittest.main()
