# -*- coding: utf-8 -*-
"""UX-H-01 v4.15/v4.17 迁移回归（ux-judge 迁移 P1）

覆盖三层：
1. 规则契约——prompts/UX-H-01.md 与 assets/agent_ux_health.md 基线同步携带
   对称性（>3% 屏宽 fail）+ 断点分档（sm 5% / md 10% / lg·xl 20%，各侧独立
   非合计）+ 弹窗豁免 + chrome 排除 + 数值先行九环数字链；
2. MINE-009 golden（run-20261009-171131）——同故障双形态在 v4.17 口径下
   双 fail（v4.4 时代 FOLD-CLOSE 42.1% 被「卡片式内边距」定性豁免误 pass）；
3. 编造留白审计（老线 v2.2.86）——SET-001-FOLD-LAND 签名：留白声称 >10% 而
   自引宽体容器 bounds 算出两侧 ≤10% → fabricated-geometry，旁路零数字
   规则触发 A6 重判。
"""

import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("h01_judge", ROOT / "assets/hypium/llm_judge.py")
judge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(judge)

PROMPT = (ROOT / "assets/hypium/prompts/UX-H-01.md").read_text(encoding="utf-8")
BASELINE = (ROOT / "assets/agent_ux_health.md").read_text(encoding="utf-8")


class H01PromptContractTests(unittest.TestCase):
    def test_prompt_carries_dual_dimension_rules(self):
        # 规则一：对称性 3% 差
        self.assertIn("3% 屏宽", PROMPT)
        self.assertIn("不对称", PROMPT)
        # 规则二：断点分档（v4.17 收紧阈值，各侧独立非合计）
        self.assertIn("[320,600)vp", PROMPT)
        self.assertIn("[600,840)vp", PROMPT)
        self.assertIn("[840,1440)vp", PROMPT)
        self.assertIn("两侧各 ≤5%", PROMPT)
        self.assertIn("两侧各 ≤10%", PROMPT)
        self.assertIn("两侧各 ≤20%", PROMPT)
        self.assertIn("非左右合计", PROMPT)

    def test_prompt_carries_exemptions_and_container_rules(self):
        self.assertIn("弹窗页面豁免", PROMPT)
        self.assertIn("左右留白不检测", PROMPT)
        self.assertIn("chrome 不计入", PROMPT)
        self.assertIn("数值先行", PROMPT)
        self.assertIn("断点定档", PROMPT)
        self.assertIn("填充比例 ≥ 95%", PROMPT)

    def test_prompt_and_baseline_carry_breakpoint_exemption(self):
        # v4.18（用户裁决 2026-10-27）：md/lg/xl 断点豁免——仅 sm 档检测；
        # 生产链路生成侧（pipeline supplementary_health）已不挂载，本条兜底
        # 手工复判与存量重放。
        for doc in (PROMPT, BASELINE):
            self.assertIn("断点豁免", doc)
            self.assertIn("md/lg/xl 不检测留白", doc)
            self.assertIn("v4.18", doc)

    def test_baseline_doc_synced_with_prompt(self):
        # 基线（agent_ux_health.md）与 prompt 同步——prompt-maintenance 纪律
        self.assertIn("对称性", BASELINE)
        self.assertIn("断点分档", BASELINE)
        self.assertIn("sm 10%→5%、md 20%→10%、lg·xl 40%→20%", BASELINE)
        self.assertIn("v4.15", BASELINE)
        self.assertIn("v4.17", BASELINE)


class Mine009GoldenTests(unittest.TestCase):
    """MINE-009（run-20261009-171131）：「我的页」内容列定宽 525px 居中预埋故障。
    v4.4 时代 FOLD-PORT 76.4% 判 fail 而 FOLD-CLOSE 42.1% 被定性豁免误 pass——
    v4.15/v4.17 双维口径下两形态均应 fail（对称居中 → 按断点档各侧独立判定）。"""

    # v4.17 分档阈值（与 prompt 契约测试互为绑定）
    TIERS = {"sm": 5.0, "md": 10.0, "lg": 20.0, "xl": 20.0}

    @staticmethod
    def _side_margin_pct(screen_px, container_px):
        return (screen_px - container_px) / 2 / screen_px * 100

    @staticmethod
    def _vp(px, density_dpi):
        return px * 160 / density_dpi

    def test_fold_port_fails_md_tier(self):
        # 折叠内屏 2224px（@480dpi → 741vp ∈ md [600,840)）
        vp = self._vp(2224, 480)
        self.assertGreaterEqual(vp, 600)
        self.assertLess(vp, 840)
        side = self._side_margin_pct(2224, 525)  # ≈38.19%
        self.assertAlmostEqual(side, 38.19, delta=0.01)
        self.assertGreater(side, self.TIERS["md"])  # 任一侧 >10% → fail

    def test_fold_close_fails_sm_tier(self):
        # 折叠外屏 1080px（@480dpi → 360vp ∈ sm [320,600)），合计留白 42.1%
        vp = self._vp(1080, 480)
        self.assertGreaterEqual(vp, 320)
        self.assertLess(vp, 600)
        side = self._side_margin_pct(1080, 625)  # (1080-625)/2 → 21.06% ≈ 合计 42.1%
        self.assertAlmostEqual(side * 2, 42.1, delta=0.1)
        self.assertGreater(side, self.TIERS["sm"])  # 任一侧 >5% → fail


class FabricatedMarginAuditTests(unittest.TestCase):
    """编造留白审计（老线 v2.2.86，SET-001-FOLD-LAND 签名）。"""

    SCREEN_W = 2584  # 折叠内屏横屏

    def _set001_answer(self):
        # 事故签名：check 自引 List bounds[44,321][2540,608]（两侧留白 88px/3.4%），
        # reason 却凭「目视」报 1060px/41.0% 判 fail
        return {
            "verdict": "fail",
            "reason": "页面未全屏：左右留白合计约 1060px（41.0%），内容列未铺满屏幕",
            "checks": [{
                "intent": "两侧留白比例",
                "verdict": "fail",
                "evidence": "DOM List bounds[44,321][2540,608]，自算留白 88px/3.4%，"
                            "但目视测量卡片边缘远大于此",
            }],
        }

    def test_set001_signature_detected(self):
        self.assertTrue(judge._h01_fabricated_margin(self._set001_answer(), self.SCREEN_W))

    def test_consistent_fail_not_flagged(self):
        ans = self._set001_answer()
        # 自引容器与 41% 声称一致（窄容器 → 两侧留白 >10%）→ 不属编造
        ans["checks"][0]["evidence"] = "DOM List bounds[44,321][1611,608]，两侧留白 1017px/39.4%"
        self.assertFalse(judge._h01_fabricated_margin(ans, self.SCREEN_W))

    def test_small_claim_not_flagged(self):
        ans = self._set001_answer()
        ans["reason"] = "左右留白合计约 88px/3.4%，处于阈值内"
        ans["verdict"] = "pass"
        self.assertFalse(judge._h01_fabricated_margin(ans, self.SCREEN_W))

    def test_audit_judgment_flags_h01_fail(self):
        ans = self._set001_answer()
        judge.audit_judgment(ans, item_id="UX-H-01", screen_w=self.SCREEN_W)
        self.assertIn("fabricated-geometry", ans.get("audit_warning", ""))

    def test_audit_judgment_ignores_other_items(self):
        ans = self._set001_answer()
        judge.audit_judgment(ans, item_id="UX-H-03", screen_w=self.SCREEN_W)
        self.assertNotIn("fabricated-geometry", ans.get("audit_warning", ""))

    def test_audit_judgment_zero_screen_skips(self):
        ans = self._set001_answer()
        judge.audit_judgment(ans, item_id="UX-H-01", screen_w=0)
        self.assertNotIn("fabricated-geometry", ans.get("audit_warning", ""))

    def test_audit_judgment_backward_compatible(self):
        ans = {"verdict": "pass", "reason": "整体正常", "checks": []}
        judge.audit_judgment(ans)  # 旧签名（无 kwargs）不崩
        self.assertIn("no-checks", ans.get("audit_warning", ""))
        self.assertIn("generic-reason", ans.get("audit_warning", ""))

    def test_needs_rejudge_bypasses_zero_digit_rule(self):
        # fabricated-geometry 在场：reason 有数字（41.0%）也必须复核（数字在场但错误）
        ans = {"verdict": "fail", "reason": "留白约 1060px/41.0%",
               "audit_warning": "fabricated-geometry"}
        self.assertTrue(judge.needs_rejudge(ans))
        # 对照：无该警告时，有数字的 reason 不触发泛化重判
        ans2 = {"verdict": "fail", "reason": "留白约 1060px/41.0%",
                "audit_warning": "no-checks"}
        self.assertFalse(judge.needs_rejudge(ans2))


if __name__ == "__main__":
    unittest.main()
