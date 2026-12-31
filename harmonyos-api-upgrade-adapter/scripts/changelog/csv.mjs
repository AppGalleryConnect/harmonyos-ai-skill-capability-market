import { hyperlink, stringifyCsv } from '../shared/format/csv.mjs';

const queryHeaders = ['Changed in SDK', 'Affected Versions', 'Title', 'Change Type'];

function singleLine(text) {
  return text.replace(/[\r\n\u0085\u2028\u2029]+/gu, ' ').trim();
}

function plainText(text) {
  return text.replace(/\[([^\]\n]+)\]\(https?:\/\/[^\s)]+\)/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\\([\\`*_{}\[\]()#+.!|\-])/g, '$1');
}

function affectedVersions({ text, overviewConditions }) {
  if (overviewConditions.length > 1) return '';
  const [condition] = overviewConditions;
  if (condition === '全部生效') return 'ALL';
  if (condition) return condition.replace(/^(targetSdkVersion\s*≥\s*\S+?)变更生效$/u, '$1');
  const threshold = text.match(/targetSdkVersion设置为大于等于\s*(\d+\.\d+\.\d+(?:\(\d+\))?)\s*时生效/u)?.[1];
  return threshold ? `targetSdkVersion ≥ ${threshold}` : '';
}

export function renderQueryCsv(entries) {
  const rows = entries.map(entry => ({
    'Changed in SDK': singleLine(entry.version),
    'Affected Versions': singleLine(affectedVersions(entry)),
    'Title': hyperlink(entry.officialEntryUrl ?? entry.sourceUrl, singleLine(plainText(entry.legacyTitle ?? entry.title))),
    'Change Type': entry.category === 'ux' ? 'UX Style and Effect Change' : 'OS API Behavior Change',
  }));
  return stringifyCsv(queryHeaders, rows);
}
