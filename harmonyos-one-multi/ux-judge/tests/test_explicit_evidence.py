import copy
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("explicit_judge", ROOT / "assets/hypium/llm_judge.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
LIBRARY = json.loads(Path(m.DEFAULT_PROMPTS_FILE).read_text(encoding="utf-8"))["items"]

class ExplicitEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.case = json.loads((ROOT / "references/explicit-evidence-example.json").read_text(encoding="utf-8"))
        self.captures = [
            {"capture_id": "home_top", "name": "01_initial", "tag": "wrong", "screenshot": "a.png"},
            {"capture_id": "home_scrolled", "name": "02_initial", "tag": "wrong", "screenshot": "b.png"}]

    def resolve(self, case=None, captures=None):
        case = self.case if case is None else case
        return m.resolve_explicit_evidence(case, m.normalize_detection_items(case["detectionItems"], LIBRARY), self.captures if captures is None else captures)

    def test_names_and_tags_do_not_select_evidence(self):
        pairs = self.resolve()
        selected = m._select_captures(dict(pairs[0][0], **pairs[0][1]), self.captures)
        self.assertEqual([x["screenshot"] for x in selected], ["a.png", "b.png"])
        self.assertEqual([x["evidence_roles"] for x in selected], [["before_scroll"], ["after_scroll"]])

    def test_legacy_input_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "evidence_schema"):
            self.resolve({"detectionItems": ["UX-H-01"]})

    def test_bad_references_and_duplicates(self):
        for mutation, message in [
            (lambda c, r: c["capturePoints"].append(c["capturePoints"][0]), "duplicate capturePoints"),
            (lambda c, r: r.append(r[0]), "duplicate captures"),
            (lambda c, r: r.pop(), "missing capture"),
            (lambda c, r: c["detectionItems"][0]["evidence"].update(after_scroll=["home_top"]), "distinct captures"),
            (lambda c, r: r[1].update(screenshot="a.png"), "distinct screenshot"),
            (lambda c, r: c["detectionItems"][0]["evidence"].update(after_scroll=[]), "after_scroll requires"),
            (lambda c, r: c["detectionItems"][0]["evidence"].update(unexpected=["home_top"]), "unknown evidence roles"),
            (lambda c, r: c.update(evidence_schema="future/v2"), "evidence_schema"),
        ]:
            c, r = copy.deepcopy(self.case), copy.deepcopy(self.captures)
            mutation(c, r)
            with self.subTest(message=message), self.assertRaisesRegex(ValueError, message):
                self.resolve(c, r)

    def test_multiple_rules_can_share_one_capture(self):
        self.case["detectionItems"].extend([
            {"itemId": "UX-H-01", "evidence": {"page_top": ["home_top"]}},
            {"itemId": "UX-H-06", "evidence": {"page_views": ["home_top", "home_scrolled"]}}])
        self.assertEqual(len(self.resolve()), 3)

    def test_inline_rule_has_observations_role(self):
        self.case["detectionItems"] = [{"itemId": "CUSTOM", "checkpoints": ["visible"], "evidence": {"observations": ["home_top"]}}]
        self.assertEqual(len(self.resolve()[0][1]["_explicit_captures"]), 1)

    def test_public_schema_matches_example(self):
        import jsonschema
        schema = json.loads((ROOT / "references/evidence.schema.json").read_text(encoding="utf-8"))
        jsonschema.validate(self.case, schema)
        for record in self.captures:
            jsonschema.validate(record, schema["$defs"]["capture"])

    def test_cli_and_emit_path_no_model(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "case.json").write_text(json.dumps(self.case), encoding="utf-8")
            (root / "captures.json").write_text(json.dumps(self.captures), encoding="utf-8")
            for name in ["a.png", "b.png"]:
                (root / name).write_bytes(b"mock image")
            cmd = [sys.executable, str(ROOT / "assets/hypium/llm_judge.py"), "--case-dir", tmp, "--check-input"]
            done = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")
            self.assertEqual(done.returncode, 0, done.stderr)
            self.assertTrue(json.loads(done.stdout)["valid"])
            self.assertFalse((root / "result.json").exists())
            # v2.2.4：emit 零模型组包——证据选择与引用校验在脚本侧（无 patch 无网络）
            jobs = m.emit_case_jobs(tmp, det_skip=False)
            self.assertEqual(len(jobs["items"]), 1)
            self.assertEqual(jobs["items"][0]["item_id"], "UX-H-02")
            self.assertEqual([i["capture_id"] for i in jobs["items"][0]["images"]],
                             ["home_top", "home_scrolled"])
            # Missing evidence fails at emit (before jobs/result are written),
            # without overwriting prior output.
            prior = (root / "result.json").read_bytes() if (root / "result.json").exists() else None
            jobs_file = root / "judgment-jobs.json"
            prior_jobs = jobs_file.read_bytes()
            (root / "b.png").unlink()
            with self.assertRaisesRegex(ValueError, "missing screenshot"):
                m.emit_case_jobs(tmp, det_skip=False)
            self.assertEqual(jobs_file.read_bytes(), prior_jobs)
            if prior is not None:
                self.assertEqual((root / "result.json").read_bytes(), prior)
