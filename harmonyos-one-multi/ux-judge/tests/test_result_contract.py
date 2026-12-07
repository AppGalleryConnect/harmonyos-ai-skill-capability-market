import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("contract_judge", ROOT / "assets/hypium/llm_judge.py")
judge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(judge)


class ContractTests(unittest.TestCase):
    def test_all_output_states_and_identity(self):
        with tempfile.TemporaryDirectory() as tmp:
            for state, extra in [("completed", {}), ("blocked", {"blocked": 1}), ("interrupted", {"interrupted": 1})]:
                result = judge.write_case_result(tmp, {"caseId": "C-1"}, {**extra})
                saved = json.loads((Path(tmp) / "result.json").read_text(encoding="utf-8"))
                self.assertEqual(saved["schema_version"], "ux-judge.result/v1")
                self.assertEqual(saved["judgment_status"], state)
                self.assertEqual(saved["case_id"], "C-1")
                self.assertEqual(saved, result)
                self.assertFalse((Path(tmp) / "result.json.tmp").exists())

    def test_directory_identity_fallback(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = judge.write_case_result(tmp, {}, {})
            self.assertEqual(result["case_id"], Path(tmp).name)

    def test_schema_is_owned_here(self):
        schema = json.loads((ROOT / "references/result.schema.json").read_text(encoding="utf-8"))
        self.assertEqual(schema["properties"]["schema_version"]["const"], judge.RESULT_SCHEMA_VERSION)
        self.assertIn("results", schema["required"])
        # v2.2.4：method 为 optional 字段（subagent 模式标记；缺省 = 历史直调产物）
        self.assertNotIn("method", schema["required"])
        self.assertEqual(schema["properties"]["method"]["type"], "string")


if __name__ == "__main__":
    unittest.main()
