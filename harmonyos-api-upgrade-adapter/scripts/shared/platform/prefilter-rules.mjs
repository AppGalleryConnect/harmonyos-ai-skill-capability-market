// 预筛规则（见 references/upgrade/prefilter-rules.md）。
// 静态规则在 prefilter-assessment 中零成本判定；
// 命中只用于跳过评估派发，结论与理由都来自官方 changelog 的适配指导，
// 规则必须保守：只在能确定"无需逐文件适配"时命中，其余情况一律继续评估。
export const prefilterRuleIds = new Set(['builtinTextStyle']);

// 工程级规则：不读源码，命中即整组免评估。只用于官方指导明确"默认行为/显示效果变更，
// 无需逐文件适配"的条目。
const projectRules = [
  {
    changeId: 'CH2026032801249',
    ruleId: 'builtinTextStyle',
    reason: '本变更为默认显示效果变更，仅需人工评估（已在报告中提醒），无需代码修改',
  },
];

export async function evaluatePrefilter({ document, rows }) {
  if (!rows.length) return null;
  const projectRule = projectRules.find(rule => rule.changeId === document.changeId);
  return projectRule ? { ruleId: projectRule.ruleId, reason: projectRule.reason } : null;
}
