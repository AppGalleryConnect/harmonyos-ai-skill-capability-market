import assert from 'node:assert/strict';

// Only the report templates' quoted and boolean attributes. Keep escaped text intact
// so that assertions can still distinguish user data from injected markup.
export function elements(html, tag, filter = {}) {
  const matches = [], stack = [];
  for (const { 0: token, index } of html.matchAll(new RegExp('</?' + tag + '(?=[\\s>])[^>]*>', 'g'))) {
    if (token.startsWith('</')) {
      const node = stack.pop();
      if (node) node.body = html.slice(node.start, index);
      continue;
    }
    const attrs = Object.fromEntries([...token.matchAll(/\s+([\w:-]+)(?:\s*=\s*"([^"]*)")?/g)]
      .map(([, key, value]) => [key, value ?? true]));
    const node = { attrs, index, start: index + token.length, body: '',
      get text() { return this.body.replace(/<[^>]+>/g, '').trim(); } };
    if (tag !== 'input' && tag !== 'img') stack.push(node);
    if (Object.entries(filter).every(([key, value]) => key === 'class'
      ? attrs.class?.split(/\s+/).includes(value) : attrs[key] === value)) matches.push(node);
  }
  return matches;
}

export function element(html, tag, filter = {}) {
  const matches = elements(html, tag, filter);
  assert.equal(matches.length, 1, 'Expected one ' + tag + ' matching ' + JSON.stringify(filter));
  return matches[0];
}

export const sectionBody = (html, label) => element(html, 'section', { 'aria-labelledby': label }).body;
export const texts = (html, tag, filter) => elements(html, tag, filter).map(node => node.text);

export function labeledRows(html) {
  return elements(html, 'tr').map(row => elements(row.body, 'td')).filter(cells => cells.length)
    .map(cells => Object.fromEntries(cells.map(cell => [cell.attrs['data-label'], cell.text])));
}
