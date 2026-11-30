// 只做词法范围和已解析的本地import连接；动态绑定保留为缺口。
export function tokensOf(text) {
  const tokens = [];
  for (let i = 0; i < text.length;) {
    const start = i, c = text[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '/' && text[i + 1] === '*') { const end = text.indexOf('*/', i + 2); i = end < 0 ? text.length : end + 2; continue; }
    if (c === '/' && (!tokens.length || ['=', '(', '[', '{', ',', ':', ';', 'return', '=>', '!'].includes(tokens.at(-1).value))) {
      let inClass = false; i++;
      while (i < text.length) {
        if (text[i] === '\\') { i += 2; continue; }
        if (text[i] === '[') inClass = true;
        if (text[i] === ']') inClass = false;
        if (text[i] === '/' && !inClass) { i++; break; }
        if (text[i] === '\n') break;
        i++;
      }
      while (i < text.length && /[a-z]/i.test(text[i])) i++;
      tokens.push({ value: text.slice(start, i), kind: 'regex', start, end: i }); continue;
    }
    if (['"', "'", '`'].includes(c)) {
      let value = ''; i++;
      while (i < text.length && text[i] !== c) {
        if (text[i] === '\\') { value += text[i + 1] ?? ''; i += 2; } else value += text[i++];
      }
      i++;
      tokens.push({ value, kind: c === '`' ? 'template' : 'string', start, end: i }); continue;
    }
    if (/[\p{ID_Start}_$]/u.test(c)) {
      i++; while (i < text.length && /[\p{ID_Continue}$]/u.test(text[i])) i++;
      tokens.push({ value: text.slice(start, i), kind: 'identifier', start, end: i }); continue;
    }
    tokens.push({ value: c, kind: 'punctuation', start, end: ++i });
  }
  return tokens;
}
export function sourceModel(text) {
  const tokens = tokensOf(text), pairs = new Map(), stack = [];
  for (let i = 0; i < tokens.length; i++) {
    const v = tokens[i].value;
    if (['{', '(', '['].includes(v) && tokens[i].kind === 'punctuation') stack.push(i);
    else if (['}', ')', ']'].includes(v) && tokens[i].kind === 'punctuation') {
      const start = stack.at(-1);
      if (start !== undefined && ({ '{': '}', '(': ')', '[': ']' })[tokens[start].value] === v) { stack.pop(); pairs.set(start, i); }
    }
  }
  const declarations = [], imports = [];
  function add(nameIndex, bodyIndex, kind) {
    const endIndex = pairs.get(bodyIndex); if (endIndex === undefined || !tokens[nameIndex]) return;
    declarations.push({ name: tokens[nameIndex].value, kind, start: kind === 'method' ? tokens[nameIndex].start : tokens[nameIndex - 1].start, bodyStart: tokens[bodyIndex].start,
      end: tokens[endIndex].end, line: text.slice(0, tokens[nameIndex].start).split('\n').length, nameIndex });
  }
  for (let i = 0; i < tokens.length; i++) {
    const v = tokens[i].value;
    if (tokens[i].kind !== 'identifier') continue;
    if (['struct', 'class', 'function'].includes(v) && tokens[i + 1]?.kind === 'identifier') {
      let body = i + 2;
      if (v === 'function') {
        while (body < tokens.length && !['(', ';', '{'].includes(tokens[body].value)) body++;
        if (tokens[body]?.value === '(') body = (pairs.get(body) ?? body) + 1;
      }
      while (body < tokens.length && !['{', ';', '}'].includes(tokens[body].value)) body++;
      if (tokens[body]?.value === '{') add(i + 1, body, v);
    }
    if (['const', 'let'].includes(v) && tokens[i + 1]?.kind === 'identifier') {
      let arrow = i + 2;
      while (arrow < tokens.length && ![';', '}'].includes(tokens[arrow].value)) {
        if (tokens[arrow].value === '=' && tokens[arrow + 1]?.value === '>') break;
        arrow++;
      }
      if (tokens[arrow]?.value === '=' && tokens[arrow + 1]?.value === '>' && tokens[arrow + 2]?.value === '{') add(i + 1, arrow + 2, 'function');
    }
  }
  const containers = declarations.filter(d => ['struct', 'class'].includes(d.kind));
  const controls = new Set(['if', 'for', 'while', 'switch', 'catch', 'with', 'function']);
  for (let i = 0; i < tokens.length - 1; i++) if (tokens[i].kind === 'identifier' && !controls.has(tokens[i].value) && tokens[i + 1].value === '(') {
    const close = pairs.get(i + 1); if (close === undefined) continue;
    let body = close + 1;
    if (tokens[body]?.value === ':') while (body < tokens.length && !['{', ';', '}'].includes(tokens[body].value)) body++;
    const container = containers.filter(d => d.bodyStart < tokens[i].start && d.end > tokens[i].end).sort((a, b) => a.end - a.start - (b.end - b.start))[0];
    if (container && tokens[body]?.value === '{' && !declarations.some(d => d.nameIndex === i) &&
      !tokens.slice(i + 2, close).some(t => t.kind === 'string') && !['.', 'new', 'return'].includes(tokens[i - 1]?.value)) {
      const insideOther = declarations.some(d => d !== container && d.bodyStart < tokens[i].start && d.end > tokens[i].end);
      if (!insideOther) add(i, body, 'method');
    }
  }
  const ownerAt = offset => declarations.filter(d => d.start <= offset && offset < d.end).sort((a, b) => (a.end - a.start) - (b.end - b.start))[0];
  for (let i = 0; i < tokens.length; i++) if (tokens[i].value === 'import') {
    let end = i + 1; while (end < tokens.length && tokens[end].kind !== 'string' && tokens[end].value !== ';') end++;
    const source = tokens[end]; if (source?.kind !== 'string') continue;
    const names = tokens.slice(i + 1, end);
    let braces = false;
    for (let j = 0; j < names.length; j++) {
      if (names[j].value === '{') { braces = true; continue; }
      if (names[j].value === '}') { braces = false; continue; }
      if (names[j].kind !== 'identifier' || ['from', 'type', 'as'].includes(names[j].value)) continue;
      const original = names[j].value, alias = names[j + 1]?.value === 'as' ? names[j + 2]?.value : original;
      const namespace = names[j - 1]?.value === 'as' && names[j - 2]?.value === '*';
      if (namespace) imports.push({ source: source.value, original: '*', local: original, start: tokens[i].start, end: source.end });
      else if (names[j - 1]?.value !== 'as') imports.push({ source: source.value, original: braces ? original : 'default', local: alias, start: tokens[i].start, end: source.end });
      if (alias !== original) j += 2;
    }
    i = end;
  }
  return { text, tokens, pairs, declarations, imports, ownerAt };
}
