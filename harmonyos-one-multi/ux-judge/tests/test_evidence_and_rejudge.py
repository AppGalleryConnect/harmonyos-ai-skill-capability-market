import importlib.util
import json
import os
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("evidence_judge", ROOT / "assets/hypium/llm_judge.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class EvidenceTests(unittest.TestCase):
    def test_unresolved_selection_rejected(self):
        with self.assertRaisesRegex(ValueError, "must be resolved"):
            m._select_captures({"id": "X"}, [{"name": "initial"}])

    def test_partial_rejudge_retains_other_items_order_and_execution(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            library = {i["id"]: i for i in json.loads(Path(m.DEFAULT_PROMPTS_FILE).read_text(encoding="utf-8"))["items"]}
            ids = [f"UX-H-{i:02}" for i in range(1, 7)]
            (root / "case.json").write_text(json.dumps({"caseId": "C", "evidence_schema": "ux-judge.evidence/v1", "capturePoints": [{"id": "a", "description": "before"}, {"id": "b", "description": "after"}], "detectionItems": [{"itemId": iid, "evidence": {r["role"]: (["b"] if r["role"] == "after_scroll" else ["a", "b"][:max(1, r.get("min", 1))]) for r in library[iid]["evidenceRequirements"]}} for iid in ids]}), encoding="utf-8")
            (root / "shot.png").write_bytes(b"image")
            (root / "after.png").write_bytes(b"after image")
            captures = root / "captures.json"
            captures.write_text(json.dumps([{"capture_id": "a", "screenshot": "shot.png"}, {"capture_id": "b", "screenshot": "after.png"}]), encoding="utf-8")
            (root / "judgments").mkdir()
            old = []
            for item in ids:
                result = {"item_id": item, "verdict": "fail" if item == ids[1] else "pass", "reason": "original"}
                old.append(result)
                path = root / "judgments" / (item + ".json")
                path.write_text(json.dumps(result), encoding="utf-8")
                os.utime(path, (captures.stat().st_mtime + 1,) * 2)
            previous = {"total": 6, "results": old, "exec_result": {"execution_status": "executed"}, "tokens": {"prompt_tokens": 100, "completion_tokens": 10, "total_tokens": 110}}
            (root / "result.json").write_text(json.dumps(previous), encoding="utf-8")
            # v2.2.4：部分重判 = emit（--items 过滤 + resume=False）→ subagent 回答 → ingest
            jobs = m.emit_case_jobs(str(root), only_items=[ids[1]], resume=False, det_skip=False)
            self.assertEqual([j["item_id"] for j in jobs["items"]], [ids[1]])
            self.assertTrue(jobs["items"][0]["rejudge"])
            answers = {"schema_version": m.ANSWERS_SCHEMA_VERSION, "case_id": "C",
                       "results": [{"item_id": ids[1], "verdict": "pass",
                                    "reason": "fixed 12px",
                                    "checks": [{"intent": "i", "verdict": "pass", "evidence": "12px"}]}]}
            (root / "subagent-answers.json").write_text(json.dumps(answers), encoding="utf-8")
            out = m.ingest_case_answers(str(root))
            self.assertEqual([r["item_id"] for r in out["results"]], ids)
            self.assertEqual(out["total"], 6)
            self.assertEqual(out["passed"], 6)
            self.assertEqual(out["rejudged"], 1)
            # 裁决 5：subagent 模式 tokens 固定 0（历史 API 用量不再续算）
            self.assertEqual(out["tokens"]["total_tokens"], 0)
            self.assertEqual(out["exec_result"], previous["exec_result"])
            # 证据换代（captures 更新）：旧未选判定全部作废——重发作业后仅剩当前项
            os.utime(captures, (captures.stat().st_mtime + 20,) * 2)
            with self.assertRaisesRegex(ValueError, "早于 captures.json"):
                m.ingest_case_answers(str(root))
            jobs2 = m.emit_case_jobs(str(root), only_items=[ids[1]], resume=False, det_skip=False)
            self.assertEqual(len(jobs2["items"]), 1)
            # 未来时间戳场景对齐：组包产物须晚于证据（captures 已被推到未来 20s）
            jobs_file = root / "judgment-jobs.json"
            future = captures.stat().st_mtime
            os.utime(jobs_file, (future + 5,) * 2)
            (root / "subagent-answers.json").write_text(json.dumps(answers), encoding="utf-8")
            out2 = m.ingest_case_answers(str(root))
            self.assertEqual(out2["total"], 1)
            self.assertEqual(out2["tokens"]["total_tokens"], 0)
