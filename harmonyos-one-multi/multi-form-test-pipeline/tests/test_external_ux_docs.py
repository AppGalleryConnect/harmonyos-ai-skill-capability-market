"""Agent入口文档不能重新引入已删除的内置UX判定约定。"""
from pathlib import Path
import unittest


class ExternalUXDocsTests(unittest.TestCase):
    def test_active_docs_do_not_reference_removed_judge_assets(self):
        root = Path(__file__).resolve().parents[1]
        files = [root / 'SKILL.md', *(root / 'references').glob('*.md')]
        removed = ('ux_judge_prompts.json', 'agent_ux_health.md',
                   'LOGIN_PREEMPT_SKIP', 'LOGIN_WALL_SKIP', 'BASELINE_COMPARE_DIRECTIVE')
        for path in files:
            source = path.read_text(encoding='utf-8').replace('<ux-judge>/assets/hypium/ux_judge_prompts.json', '<external-rule-contract>')
            for term in removed:
                with self.subTest(file=path.name, term=term):
                    self.assertNotIn(term, source)

    def test_integration_uses_current_default_and_public_contract(self):
        root = Path(__file__).resolve().parents[1]
        source = (root / 'references/ux-judge-integration.md').read_text(encoding='utf-8')
        self.assertIn('`main` 分支最新提交', source)
        self.assertNotIn('`explicit-evidence`', source)
        self.assertIn('不调用模型', source)
        self.assertIn('ux_result_import.py', source)
