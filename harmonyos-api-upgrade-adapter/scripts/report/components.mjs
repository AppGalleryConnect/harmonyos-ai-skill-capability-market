const deprecatedStates = ['MODIFIED', 'NO_CHANGE', 'DECISION_REQUIRED', 'EVIDENCE_GAP', 'PENDING', 'OUT_OF_SCOPE'];
const labels = { REPORT_ONLY: '仅提示', PENDING: '未处理', MODIFIED: '已修改', NO_CHANGE: '无需修改', DECISION_REQUIRED: '待决策', EVIDENCE_GAP: '证据不足', OUT_OF_SCOPE: '范围外' };
const h = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const decode = value => value.replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');

// 中文锚点可以紧接正文标点。仅保留 URL 内成对的括号，避免吞掉 Markdown 的右括号。
function textUrlEnd(text, start) {
  let end = start, parentheses = 0, brackets = 0;
  for (; end < text.length; end++) {
    const ch = text[end];
    if (/[\s<>"`{}。，、；：！？…（）【】〈〉《》「」『』‘’“”～·—]/u.test(ch)) break;
    if (ch === '(') parentheses++;
    if (ch === '[') brackets++;
    if (ch === ')' && --parentheses < 0) break;
    if (ch === ']' && --brackets < 0) break;
  }
  while (end > start && /[.,;:!?']/.test(text[end - 1])) end--;
  return end;
}

function linkify(value) {
  const text = String(value ?? '');
  let html = '', cursor = 0;
  for (const { index } of text.matchAll(/https?:\/\//gi)) {
    if (index < cursor) continue;
    const end = textUrlEnd(text, index);
    const url = text.slice(index, end);
    if (!URL.canParse(url)) continue;
    const escaped = h(url);
    html += h(text.slice(cursor, index)) + `<a href="${escaped}" target="_blank" rel="noopener">${escaped}</a>`;
    cursor = end;
  }
  return html + h(text.slice(cursor));
}

const counts = values => Object.fromEntries([...new Set(values)].map(value => [value, values.filter(v => v === value).length]));
const countText = (values, unit = '处') => Object.entries(counts(values)).map(([key, value]) => `${labels[key] ?? key} ${value} ${unit}`).join('；') || `0 ${unit}`;
const text = value => value === undefined || value === null || value === '' ? '未提供，需补充依据' : value;
// caption 是标题右侧的一句话说明（本节结论或条数），由调用方按需转义；anchor 是章节自身的锚点 id。
const panel = (id, title, body, caption = '', anchor = '') => `<section${anchor ? ` id="${anchor}"` : ''} class="panel" aria-labelledby="${id}"><div class="section-heading"><h2 id="${id}">${h(title)}</h2>${caption ? `<span class="caption">${caption}</span>` : ''}</div>${body}</section>`;
const narrativeFor = (input, group) => (input.changes ?? []).find(item => group.identity && item.identity === group.identity
  || group.ruleId && item.ruleId === group.ruleId && item.version === group.version
  || !group.identity && Array.isArray(item.rowIds) && item.rowIds.length === group.rowIds.length && group.rowIds.every(id => item.rowIds.includes(id)));

const statusText = value => ({ PASS: '已通过', FAIL: '失败', STALE: '证据过期', NOT_RUN: '未执行', UNVERIFIED: '未验证', '未运行': '未执行' }[value] ?? value);

function upgradeStatus(value) {
  const label = statusText(value);
  const tone = /失败|FAIL/.test(label) ? 'fail' : ['已通过', '授权范围全部通过', '通过'].includes(label) ? 'pass' : 'warn';
  return `<span class="status-pill pill-${tone}${label.length > 6 ? ' long' : ''}">${h(label)}</span>`;
}

function codeBlock(hunk, links) {
  const content = hunk.lines.map(line => {
    const { number, mark, value } = line;
    const kind = mark === '+' ? ' add' : mark === '-' ? ' del' : '';
    const link = links.get(line);
    const label = link ? '<a href="#' + link + '">' + number + '</a>' : number;
    return '<div class="cl' + kind + '"><span class="ln">' + label + '</span><span class="mk">'
      + (mark === '-' ? '−' : mark) + '</span><code>' + h(value) + '</code></div>';
  }).join('');
  return '<pre class="chg-code">' + content + '</pre>';
}

function scanTable(rows, columns = ['变更', '生效条件', '调用', '处理结果'], filter = '') {
  return `<div class="scan-table">
    <div class="scan-actions" hidden>${filter}<button type="button" data-expand="true">全部展开</button><button type="button" data-expand="false">全部收拢</button></div>
    <div class="scan-columns hit-columns" aria-hidden="true">${columns.map(label => `<span>${label}</span>`).join('')}</div>
    ${rows}</div>`;
}

function scanCell(label, content) {
  return `<span class="scan-cell"><span class="scan-label">${label}</span>${content}</span>`;
}

function navigation(title, items) {
  return `<aside aria-label="文档导航" class="word-nav"><div class="word-nav-header"><span class="word-nav-doc">${h(title)}</span><span class="word-nav-tag">导航</span></div>`
    + '<ul class="word-nav-list">' + items.map(([id, label]) => '<li><a class="word-nav-link" href="#' + id + '">' + label + '</a></li>').join('') + '</ul></aside>';
}

export { deprecatedStates, labels, h, decode, linkify, counts, countText, text, panel, narrativeFor, statusText, upgradeStatus, codeBlock, scanTable, scanCell, navigation };
