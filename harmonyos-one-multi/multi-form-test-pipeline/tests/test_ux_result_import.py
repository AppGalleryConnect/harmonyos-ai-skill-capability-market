import copy
import json
import tempfile
import unittest
from pathlib import Path
from assets.hypium.ux_result_import import import_result, validate_result
from assets.hypium.report_builder import build_report


def sample(verdicts=("pass", "skip")):
    rows = [{"item_id": str(i), "verdict": v, "reason": "evidence"} for i, v in enumerate(verdicts)]
    return {"schema_version": "ux-judge.result/v1", "case_id": "CASE-1",
            "judgment_status": "completed", "total": len(rows),
            "passed": verdicts.count("pass"), "failed": verdicts.count("fail"),
            "skipped": verdicts.count("skip"), "blocked": 0,
            "success": "fail" not in verdicts, "results": rows,
            "tokens": {"prompt_tokens": 3, "completion_tokens": 2, "total_tokens": 5}}


class ImportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.case = self.root / "cases/CASE-1"
        self.case.mkdir(parents=True)
        (self.case / "case.json").write_text(json.dumps({"caseId": "CASE-1"}), encoding="utf-8")
        self.source = self.root / "public.json"

    def write_source(self, data):
        self.source.write_text(json.dumps(data, indent=2), encoding="utf-8")

    def test_import_preserves_raw_and_skip_semantics_and_builds_report(self):
        self.write_source(sample())
        result = import_result(self.case, self.source)
        self.assertEqual(result["passed"], 1)
        self.assertEqual(result["results"][1]["verdict"], "skip")
        self.assertEqual((self.case / "ux-judge-result.json").read_bytes(), self.source.read_bytes())
        report = json.loads((self.root / "03-ux-health-report.json").read_text(encoding="utf-8"))
        self.assertEqual(report["pass_rate"], 100)
        self.assertEqual(report["tokens_total"]["total_tokens"], 5)
        self.assertIn("<html", build_report(str(self.root), "Contract test"))

    def test_invalid_version_case_count_and_usage_rejected_without_write(self):
        for field, value in [("schema_version", "v999"), ("case_id", "OTHER"), ("passed", 99), ("tokens", {})]:
            data = sample()
            data[field] = value
            self.write_source(data)
            with self.assertRaises(ValueError):
                import_result(self.case, self.source)
            self.assertFalse((self.case / "result.json").exists())

    def test_failed_execution_preserved(self):
        self.write_source(sample())
        target = self.case / "result.json"
        target.write_text('{"execution_status":"error"}', encoding="utf-8")
        before = target.read_bytes()
        with self.assertRaises(ValueError):
            import_result(self.case, self.source)
        self.assertEqual(target.read_bytes(), before)

    def test_same_directory_output_supported(self):
        self.source = self.case / "result.json"
        self.write_source(sample(("fail",)))
        result = import_result(self.case, self.source)
        self.assertFalse(result["success"])
        self.assertEqual(result["failed"], 1)
        self.assertEqual(json.loads((self.case / "ux-judge-result.json").read_text())["failed"], 1)

    def test_interrupted_is_not_defect(self):
        data = sample(("fail",))
        data.update(judgment_status="interrupted", failed=0, interrupted=1)
        data["results"][0]["interrupted"] = True
        validate_result(data, "CASE-1")

    def test_completed_does_not_mean_pass(self):
        self.write_source(sample(("fail",)))
        self.assertFalse(import_result(self.case, self.source)["success"])
