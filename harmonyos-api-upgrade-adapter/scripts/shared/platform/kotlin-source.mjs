// Offsets are UTF-16 offsets, matching Node strings and the CSV column convention.
export function kotlinTokens(text, { expandTemplates = false } = {}) {
  const tokens = [];
  let index = 0;

  function lineComment() {
    const next = text.indexOf('\n', index + 2);
    index = next < 0 ? text.length : next;
  }

  function blockComment() {
    let depth = 1;
    index += 2;
    while (index < text.length && depth) {
      if (text.startsWith('/*', index)) { depth++; index += 2; }
      else if (text.startsWith('*/', index)) { depth--; index += 2; }
      else index++;
    }
  }

  const word = /[\p{L}\p{N}_]+/uy;
  const reference = /[\p{L}_][\p{L}\p{N}_]*|`[^`\r\n]+`/uy;
  const prefix = /\${2,}(?=")/y;
  const push = (start, end, value = text.slice(start, end)) => tokens.push({ value, start, end });

  function quoted(emit, dollars = 1) {
    const start = index;
    const quote = text.startsWith('"""', index) ? '"""' : text[index];
    index += quote.length;
    let expanded = false;
    while (index < text.length) {
      if (text.startsWith(quote, index)) {
        if (expanded) push(index, index + quote.length, ')');
        index += quote.length;
        break;
      }
      if (quote !== '"""' && text[index] === '\\') { index += 2; continue; }
      if (quote === "'" || text[index] !== '$') { index++; continue; }
      const first = index;
      while (text[index] === '$') index++;
      if (index - first < dollars) continue;
      const expression = text[index] === '{';
      reference.lastIndex = index;
      const name = !expression && reference.exec(text);
      if (!expression && !name) continue;

      // A template is one operand. Group its expressions without introducing a
      // lambda receiver or losing the enclosing scope and original UTF-16 offsets.
      if (emit && expandTemplates) {
        if (expanded) push(index - dollars, index, ',');
        else push(start, start + quote.length, '(');
        expanded = true;
      }
      if (expression) {
        index++;
        code(true, expanded);
      } else {
        if (expanded) push(index, reference.lastIndex);
        index = reference.lastIndex;
      }
    }
    // Keep literal tokens intact for Gradle DSL, declarations and JsObject names.
    if (emit && !expanded) push(start, index);
  }

  function code(nested, emit) {
    let depth = 0;
    while (index < text.length) {
      if (/\s/.test(text[index])) { index++; continue; }
      if (text.startsWith('//', index)) { lineComment(); continue; }
      if (text.startsWith('/*', index)) { blockComment(); continue; }
      const start = index;
      if (nested && text[index] === '}' && depth === 0) { index++; return; }
      if (text[index] === '{') depth++;
      if (text[index] === '}') depth--;
      if (text[index] === '$' && expandTemplates) {
        prefix.lastIndex = index;
        const match = prefix.exec(text);
        if (match) { index = prefix.lastIndex; quoted(emit, match[0].length); continue; }
      }
      if (text[index] === '"' || text[index] === "'") { quoted(emit); continue; }
      word.lastIndex = index;
      if (word.test(text)) index = word.lastIndex;
      else if (text[index] === '`') {
        const close = text.indexOf('`', index + 1);
        index = close < 0 ? text.length : close + 1;
      } else index++;
      if (emit) push(start, index);
    }
  }
  code(false, true);
  return tokens;
}

export function tokenBlock(tokens, opening, open = '{', close = '}') {
  if (tokens[opening] !== open) return null;
  let depth = 1;
  for (let i = opening + 1; i < tokens.length; i++) {
    if (tokens[i] === open) depth++;
    if (tokens[i] === close && --depth === 0) return { body: tokens.slice(opening + 1, i), end: i };
  }
  return null;
}
