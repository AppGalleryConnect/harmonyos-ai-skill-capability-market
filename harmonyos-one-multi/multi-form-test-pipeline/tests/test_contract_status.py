import json
import tempfile
import unittest
from pathlib import Path

from assets.hypium.contract_status import (
    backfill_case,
    complete_run_state,
    derive_contract,
    derive_state_results,
    init_run_state,
    load_run_state,
    touch_run_state,
)


def result(**kw):
    base = {"results": [], "total": 0, "passed": 0, "failed": 0, "skipped": 0}
    base.update(kw)
    return base


class FourStateTests(unittest.TestCase):
    def test_gate_skip_is_not_applicable_with_reason(self):
        c = derive_contract(result(
            execution_status="not_executed_gated",
            results=[{"item_id": "__device_gate__", "verdict": "skip",
                      "reason": "分配设备不在线：requires.sn=SN-X"}]))
        self.assertEqual(c, {"status": "not_applicable",
                             "reason": "分配设备不在线：requires.sn=SN-X"})

    def test_form_unreachable_is_failed_matching_denominator(self):
        c = derive_contract(result(
            execution_status="env_mismatch",
            env_block={"kind": "form_unreachable", "reason": "折叠态不可达"}))
        self.assertEqual(c, {"status": "failed", "reason": "折叠态不可达"})

    def test_rotation_channel_dead_is_not_verified(self):
        c = derive_contract(result(
            execution_status="env_mismatch",
            env_block={"kind": "rotation_channel_dead", "reason": "无回执"}))
        self.assertEqual(c, {"status": "not_verified", "reason": "无回执"})

    def test_exec_result_carrier_shape(self):
        c = derive_contract(result(
            exec_result={"execution_status": "error",
                         "env_block": {"kind": "form_unreachable", "reason": "md 不可达"}}))
        self.assertEqual(c["status"], "failed")

    def test_pass_skip_mix_is_passed_with_null_reason(self):
        c = derive_contract(result(
            execution_status="executed",
            results=[{"item_id": "a", "verdict": "pass", "reason": "r"},
                     {"item_id": "b", "verdict": "skip", "reason": "无输入框"}]))
        self.assertEqual(c, {"status": "passed", "reason": None})

    def test_fail_reason_and_login_wall_attribution(self):
        c = derive_contract(result(
            execution_status="executed", login_wall=True,
            results=[{"item_id": "a", "verdict": "fail", "reason": "登录墙阻挡"}]))
        self.assertEqual(c["status"], "failed")
        self.assertIn("未登录受阻（v2.2.93 计 fail 进分母", c["reason"])
        self.assertTrue(c["reason"].endswith("登录墙阻挡"))

    def test_interrupted_page_mismatch_and_pending_are_not_verified(self):
        for kw in (
            {"results": [{"item_id": "a", "verdict": "fail", "reason": "r",
                          "interrupted": True}]},
            {"results": [{"item_id": "a", "verdict": "page_mismatch", "reason": "r"}]},
            {},
        ):
            self.assertEqual(
                derive_contract(result(execution_status="executed", **kw))["status"],
                "not_verified")

    def test_all_skip_is_not_applicable_with_row_reason(self):
        c = derive_contract(result(
            execution_status="executed",
            results=[{"item_id": "a", "verdict": "skip", "reason": "无弹窗"}]))
        self.assertEqual(c, {"status": "not_applicable", "reason": "无弹窗"})


class StateResultsTests(unittest.TestCase):
    def case(self):
        return {"caseId": "ADAPT-SIZE-001-FOLD", "form": "foldable",
                "stateMap": {"折叠态 sm 列表单列": {"orientation": "collapsed",
                                                  "breakpoint": "sm"},
                             "展开 md 列表双列": {"orientation": "expanded",
                                                "breakpoint": "md"}}}

    def judged(self):
        return result(execution_status="executed",
                      results=[{"item_id": "ADAPT-SIZE-001-FOLD-CP1",
                                "verdict": "fail", "reason": "仍单列",
                                "checks": [
                                    {"intent": "1. 折叠态 sm 列表单列", "verdict": "pass",
                                     "evidence": "单列 ok"},
                                    {"intent": "2. 展开 md 列表双列", "verdict": "fail",
                                     "evidence": "仍单列"}]}])

    def test_join_by_numbered_intent(self):
        sr = derive_state_results(self.judged(), self.case())
        self.assertEqual(sr["foldable-collapsed"]["status"], "passed")
        self.assertEqual(sr["foldable-expanded"]["status"], "failed")
        self.assertEqual(sr["foldable-expanded"]["reason"], "仍单列")

    def test_no_statemap_returns_none(self):
        self.assertIsNone(derive_state_results(self.judged(), {"caseId": "x"}))

    def test_no_checks_falls_back_to_case_level(self):
        no_checks = result(execution_status="executed",
                           results=[{"item_id": "CP1", "verdict": "pass", "reason": "ok"}])
        sr = derive_state_results(no_checks, self.case())
        for v in sr.values():
            self.assertEqual(v["status"], "passed")
            self.assertIn("沿用用例级结论", v["note"])


class RunStateAndBackfillTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def test_lifecycle_running_touch_complete_no_regression(self):
        init_run_state(str(self.root))
        self.assertEqual(load_run_state(str(self.root))["run_state"], "running")
        touch_run_state(str(self.root))
        complete_run_state(str(self.root))
        touch_run_state(str(self.root))  # 完成后心跳不回退
        state = load_run_state(str(self.root))
        self.assertEqual(state["run_state"], "completed")
        self.assertIn("completed_at", state)

    def test_backfill_idempotent_and_uxh_gated(self):
        adapt = self.root / "cases/ADAPT-X-001-FOLD"
        adapt.mkdir(parents=True)
        (adapt / "case.json").write_text(
            json.dumps({"caseId": "ADAPT-X-001-FOLD", "form": "foldable"}), encoding="utf-8")
        (adapt / "result.json").write_text(
            json.dumps(result(execution_status="not_executed_gated",
                              results=[{"item_id": "g", "verdict": "skip",
                                        "reason": "设备缺席"}])), encoding="utf-8")
        updated = backfill_case(str(adapt))
        self.assertEqual(updated["contract"]["status"], "not_applicable")
        self.assertIsNone(backfill_case(str(adapt)))  # 幂等
        uxh = self.root / "cases/UX-HEALTH-HOME-001-SM"
        uxh.mkdir(parents=True)
        (uxh / "case.json").write_text(
            json.dumps({"caseId": "UX-HEALTH-HOME-001-SM"}), encoding="utf-8")
        (uxh / "result.json").write_text(
            json.dumps(result(execution_status="not_executed_gated",
                              results=[{"item_id": "g", "verdict": "skip",
                                        "reason": "设备缺席"}])), encoding="utf-8")
        self.assertIsNone(backfill_case(str(uxh)))  # UX-HEALTH 不输出契约字段

    def test_backfill_excludes_digest_health_naming(self):
        # v2.2.142：HEALTH-<digest>（v2.2.131 起健康证据去重的实际命名）同样
        # 不输出契约字段——此前守卫只认 UX-HEALTH- 全部漏拦，
        # run-20261026-203319 12/12 健康用例被回填伪契约的回归
        hp = self.root / "cases/HEALTH-38f5d2faf7b90facd6f147367b9caa22"
        hp.mkdir(parents=True)
        (hp / "case.json").write_text(
            json.dumps({"caseId": "HEALTH-38f5d2faf7b90facd6f147367b9caa22"}), encoding="utf-8")
        (hp / "result.json").write_text(
            json.dumps(result(results=[{"item_id": "UX-H-03", "verdict": "fail",
                                        "reason": "x"}])), encoding="utf-8")
        self.assertIsNone(backfill_case(str(hp)))  # HEALTH-<digest> 不输出契约字段
        data = json.loads((hp / "result.json").read_text(encoding="utf-8"))
        self.assertNotIn("contract", data)


if __name__ == "__main__":
    unittest.main()
