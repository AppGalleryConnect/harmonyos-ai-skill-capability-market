# -*- coding: utf-8 -*-
"""ADAPT 检测范围上限规则锚点断言（v2.2.146）。

指令层软约束（用户裁决 2026-10-27，重启此前搁置的点对点约束议题）：检测范围
以 issue 声明修改内容为界，不检测范围外内容。三处文本落点——SKILL.md 生成段
主句 / checkpoint-rules.md §检测范围上限（细则+实证+边界口径）/ stage2 ADAPT
用例节引用行。本测试机械钉住话术在场与唯一，防文档漂移；软约束的行为验证靠
后续真实 run（ADAPT-B01-UI-002-MD 型范围外混入事故应不再出现，存量不回改）。
"""
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
SKILL = (REPO / "SKILL.md").read_text(encoding="utf-8")
RULES = (REPO / "references" / "checkpoint-rules.md").read_text(encoding="utf-8")
STAGE2 = (REPO / "references" / "stage2-test-case-gen.md").read_text(encoding="utf-8")


class DetectionScopeRuleAnchorTests(unittest.TestCase):
    def test_skill_md_carries_scope_sentence(self):
        # 流程层主句唯一在场，三通道点名 + Health 分工表述
        self.assertEqual(SKILL.count("检测范围以 issue 声明的修改内容为上限"), 1)
        self.assertIn("检查点、expected、prompt", SKILL)
        self.assertIn("兜底判据", SKILL)
        self.assertIn("Health 通道整页巡查覆盖", SKILL)
        self.assertIn("references/checkpoint-rules.md", SKILL)  # 总则链接在场

    def test_checkpoint_rules_carries_scope_section(self):
        # 总则层新节唯一在场：节名 + 主句
        self.assertEqual(RULES.count("## 检测范围上限"), 1)
        self.assertEqual(RULES.count("只覆盖 issue 声明的修改内容"), 1)
        # 实证回灌锚点
        self.assertIn("ADAPT-B01-UI-002-MD", RULES)
        # 三条边界口径（防误伤）在场
        self.assertIn("功能可用性降级（页面加载/核心交互/导航）", RULES)
        self.assertIn("执行侧页面身份确认", RULES)
        self.assertIn("上报归 Health 通道", RULES)
        # 向下溯源/向上封顶互锁表述
        self.assertIn("向下溯源", RULES)
        self.assertIn("向上封顶", RULES)
        # 自检清单行 + 总则版本对账
        self.assertIn("检测项全部落在 issue 声明的修改内容范围内", RULES)
        self.assertIn("总则版本 2.8.0", RULES)

    def test_stage2_carries_reference_line(self):
        # 生成时刻引用行唯一在场
        self.assertEqual(STAGE2.count("**检测范围上限**（v2.8）"), 1)
        self.assertIn("§检测范围上限", STAGE2)
        self.assertIn("范围外异常归 Health 通道", STAGE2)


if __name__ == "__main__":
    unittest.main()
