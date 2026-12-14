# -*- coding: utf-8 -*-
"""unsubstantiated-fail 守卫回归（v2.2.1）

实证来源 run-20261023-182708 HEALTH-38f5d2 UX-H-03（大图大字）：
两轮判定（原始 + --rejudge）均为 verdict 字段 fail、checks 5/5 pass、
reason 以「Verdict 应为 pass」结尾——fail 结论无任何审计链支撑，
原版本无守卫捕获，复核层只能 uncertain 保留 fail。

守卫语义（与 fabricated-geometry 同型：标警不否决 + 强制 A6 重判）：
- 触发：verdict=fail 且 checks 非空且无任何 verdict=fail 的检查项
- 不触发：checks 含 fail（有支撑）；pass；checks 为空（归 no-checks）；skip
- needs_rejudge 对该警告旁路零数字规则（reason 数字在场也强制重判）
"""

import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("usf_judge", ROOT / "assets/hypium/llm_judge.py")
judge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(judge)


def _check(intent="意图", verdict="pass", evidence="证据 100px<200px"):
    return {"intent": intent, "verdict": verdict, "evidence": evidence}


class GuardTriggerTests(unittest.TestCase):
    def test_fail_with_all_pass_checks_flags(self):
        # 案例 1 核心形态：fail + checks 全 pass
        ans = {"verdict": "fail",
               "reason": "标题 W/N=72.5px < 105px，图高 810px<1221px。结论：所有指标均未超标。Verdict 应为 pass。",
               "checks": [_check("标题字号"), _check("图高")]}
        judge.audit_judgment(ans, item_id="UX-H-03")
        self.assertIn("unsubstantiated-fail", (ans.get("audit_warning") or "").split(","))

    def test_fail_with_all_skip_checks_flags(self):
        # 全 skip 同样无 fail 支撑
        ans = {"verdict": "fail", "reason": "存在布局问题",
               "checks": [_check("a", "skip"), _check("b", "skip")]}
        judge.audit_judgment(ans)
        self.assertIn("unsubstantiated-fail", (ans.get("audit_warning") or "").split(","))

    def test_case1_replica_end_to_end(self):
        # run-20261023-182708 UX-H-03 复刻：5/5 pass checks + 自认 pass 的 reason
        ans = {"verdict": "fail",
               "reason": ("轮播图高度 810px 占 33.2%<50%；'首页' W/N=72.5<105。"
                          "结论：所有指标均未超标。Verdict 应为 pass。"),
               "checks": [_check("标题"), _check("分类文字"), _check("轮播高度"),
                          _check("卡片图高度"), _check("布局错乱")]}
        judge.audit_judgment(ans, item_id="UX-H-03")
        warnings = (ans.get("audit_warning") or "").split(",")
        self.assertIn("unsubstantiated-fail", warnings)
        # 数字在场仍须强制重判（旁路零数字规则）
        self.assertTrue(judge.needs_rejudge(ans))


class GuardNonTriggerTests(unittest.TestCase):
    def test_fail_with_fail_check_not_flagged(self):
        # checks 含 fail → fail 有支撑，不触发
        ans = {"verdict": "fail", "reason": "图高 1300px > 1221px 超标",
               "checks": [_check("标题"), _check("图高", "fail", "1300px>1221px")]}
        judge.audit_judgment(ans)
        self.assertNotIn("unsubstantiated-fail", (ans.get("audit_warning") or "").split(","))

    def test_pass_not_flagged(self):
        ans = {"verdict": "pass", "reason": "全部达标 72.5<105",
               "checks": [_check("标题"), _check("图高")]}
        judge.audit_judgment(ans)
        self.assertFalse(ans.get("audit_warning"))

    def test_empty_checks_goes_to_no_checks_not_usf(self):
        # checks 为空走既有 no-checks，不叠 unsubstantiated-fail
        ans = {"verdict": "fail", "reason": "存在布局问题 100px", "checks": []}
        judge.audit_judgment(ans)
        warnings = (ans.get("audit_warning") or "").split(",")
        self.assertIn("no-checks", warnings)
        self.assertNotIn("unsubstantiated-fail", warnings)

    def test_skip_verdict_untouched(self):
        ans = {"verdict": "skip", "reason": "弹窗页面豁免",
               "checks": [_check("a", "skip")]}
        judge.audit_judgment(ans)
        self.assertFalse(ans.get("audit_warning"))


class RejudgeBypassTests(unittest.TestCase):
    def test_bypasses_zero_digit_rule(self):
        # 复核旁路：数字在场也必须重判（与 bg_exempt/fabricated-geometry 同型）
        ans = {"verdict": "fail",
               "reason": "W/N=72.5px、810px<1221px 全部达标，无 fail 依据",
               "checks": [_check("标题")],
               "audit_warning": "unsubstantiated-fail"}
        self.assertTrue(judge.needs_rejudge(ans))

    def test_no_checks_warning_with_digits_still_no_rejudge(self):
        # 对照：no-checks 警告 + reason 有数字 → 不触发重判（既有行为不变）
        ans = {"verdict": "fail", "reason": "问题尺寸 100px",
               "audit_warning": "no-checks"}
        self.assertFalse(judge.needs_rejudge(ans))

    def test_backward_compatible_signature(self):
        # 旧签名调用不炸（默认参数）
        ans = {"verdict": "fail", "reason": "r", "checks": [_check("a")]}
        judge.audit_judgment(ans)
        self.assertIn("unsubstantiated-fail", (ans.get("audit_warning") or "").split(","))


class ConfigContractTests(unittest.TestCase):
    def test_audit_rule_documents_warning(self):
        import json
        data = json.loads((ROOT / "assets/hypium/ux_judge_prompts.json").read_text(encoding="utf-8"))
        rule = data["aggregation"]["audit_rule"]
        self.assertIn("unsubstantiated-fail", rule)
        self.assertEqual(data["version"], "2.2.2")


if __name__ == "__main__":
    unittest.main()
