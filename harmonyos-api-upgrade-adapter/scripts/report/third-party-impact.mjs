import { entryUrl } from '../shared/platform/document-links.mjs';
import { thirdPartyEvaluationText } from '../shared/format/third-party-results.mjs';

export function relatedChanges(documents, sdk, changeIds) {
  return documents.filter(doc => doc.version === sdk && changeIds.includes(doc.changeId))
    .map(doc => ({ title: doc.title, url: entryUrl(doc.officialEntryUrl) ?? entryUrl(doc.ruleEntryUrl) }));
}

// Remove audit narration only in the HTML projection. "默认配置无需适配"
// describes a trigger condition, and "需核对" can be an actionable instruction.
function auditSentence(sentence) {
  return /^(?:扫描覆盖完整|已逐条核对无需适配|其余工具类（[^。]+）均不受影响)$/.test(sentence)
    || (/^其余.*(?:命中|规则包)/.test(sentence)
      && /(?:均不触发|无需适配|无对应代码路径|不触发或仅需关注的默认行为变更)$/.test(sentence));
}

export function impactText(value) {
  const original = thirdPartyEvaluationText(value).trim();
  const text = original
    .replace(/^已(?:按 OHPM 发布包核对该版本库源码|核对 OHPM 发布包)（[^。\n]*?[）)]。\s*/, '')
    .replace(/^扫描器规则包在库源码范围内零命中，但静态核对发现/, '')
    .replace(/^命中\s*\d+\s*处\s*(?:UX\s*)?默认行为变更[：:]\s*/, '')
    .replace(/。\s*本条结论适用于宿主 targetSdkVersion ≥ 26\.0\.0 的应用；按升级后默认不再保持旧弹窗观感的口径，本版本受影响。$/, '。')
    .split(/(?<=[。；\n])/)
    .filter(part => !auditSentence(part.trim().replace(/[。；]$/, '')))
    .join('').trim().replace(/；$/, '。');
  return text;
}
