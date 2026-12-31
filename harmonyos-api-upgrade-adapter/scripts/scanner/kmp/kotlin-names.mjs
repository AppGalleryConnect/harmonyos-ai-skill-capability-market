// The scanner only needs declaration visibility, not a Kotlin type checker. Keep file,
// member and local bindings separate and never export a parameter or a local to its package.
const identifier = /^(?:[\p{L}_][\p{L}\p{N}_]*|`[^`]+`)$/u;
const declarations = new Set(['fun', 'class', 'interface', 'object', 'typealias', 'val', 'var']);
const closing = new Map([['(', ')'], ['{', '}'], ['[', ']']]);
const continuation = new Set(['.', '?', '=', ',', ':', '+', '-', '*', '/', '%', '&', '|', '<', '!']);

export function kotlinNames(tokens, source) {
  const values = tokens.map(token => token.value);
  const stack = [], owner = [], end = new Map();
  for (let i = 0; i < values.length; i++) {
    const parent = stack.at(-1);
    owner[i] = parent;
    if (closing.has(values[i])) stack.push(i);
    else if (closing.get(values[parent]) === values[i]) end.set(stack.pop(), i);
  }
  const limit = i => end.get(owner[i]) ?? values.length;
  const newline = i => i > 0 && /[\n\r]/.test(source.slice(tokens[i - 1].end, tokens[i].start));
  const members = new Set(), plainClasses = new Set(), exported = new Set(), bindings = new Map(), declared = new Set();
  function bind(i, start, stop, global = false, visible = false) {
    if (!identifier.test(values[i] ?? '')) return;
    const name = values[i].replace(/^`|`$/g, '');
    declared.add(i);
    if (visible) exported.add(name);
    if (!bindings.has(name)) bindings.set(name, []);
    bindings.get(name).push({ i, start, stop, global });
  }
  function declare(i, keyword, localStart = i) {
    const block = owner[keyword];
    const global = block === undefined;
    let first = keyword;
    while (first > 0 && !newline(first) && ![';', '{', '}'].includes(values[first - 1])) first--;
    bind(i, global || members.has(block) ? block ?? 0 : localStart, limit(keyword), global,
      global && !values.slice(first, keyword).includes('private'));
  }
  // Expression-bodied functions and single-statement loops have no closing brace.
  function expressionEnd(first, stop) {
    for (let j = first; j < stop; j++) {
      if (values[j] === ';' || j > first && newline(j) && !continuation.has(values[j - 1]) &&
          !['.', '?', 'else', 'catch', 'finally'].includes(values[j])) return j;
      j = end.get(j) ?? j;
    }
    return stop;
  }
  function parameters(open, stop) {
    for (let j = open + 1; j < end.get(open); j++) {
      if (owner[j] === open && (values[j + 1] === ':' || values[j + 1] === 'in')) bind(j, j, stop);
      j = end.get(j) ?? j;
    }
  }
  for (let i = 0; i < values.length; i++) {
    const value = values[i], parent = owner[i];
    if (value === '-' && values[i + 1] === '>' && values[parent] === '{' &&
        !declarations.has(values[parent + 1]) && (identifier.test(values[i - 1] ?? '') || values[i - 1] === ')')) {
      // Lambda parameters, including comma-separated and destructured arguments.
      const parameters = [];
      for (let j = parent + 1; j < i; j++) {
        if ([';', '{', '=', '-'].includes(values[j])) { parameters.length = 0; break; }
        if (j === parent + 1 || values[j - 1] === ',') {
          if (values[j] === '(' && end.get(j) < i) {
            for (let k = j + 1; k < end.get(j); k++) parameters.push(k);
          } else parameters.push(j);
        }
        j = end.get(j) ?? j;
      }
      for (const parameter of parameters) bind(parameter, i, limit(i));
      continue;
    }
    if (value === 'for' || value === 'catch' || value === 'constructor') {
      const close = end.get(i + 1);
      if (close !== undefined) parameters(i + 1, end.get(close + 1) ?? expressionEnd(close + 1, limit(i)));
      continue;
    }
    if (!declarations.has(value) || values[parent] === '(' || values[i - 1] === ':') continue;
    if (value === 'val' || value === 'var' || value === 'typealias') {
      // An initializer still sees the outer binding, e.g. val close = close(env, scope).
      const start = parent !== undefined && !members.has(parent) ? expressionEnd(i + 1, limit(i)) : undefined;
      if (values[i + 1] === '(') {
        for (let j = i + 2; j < end.get(i + 1); j++) declare(j, i, start);
      } else declare(i + 1, i, start);
      continue;
    }
    const fn = value === 'fun';
    if (!fn) declare(i + 1, i);
    let args, stop = limit(i), angles = 0, supertype = false;
    for (let j = i + 1; j < stop; j++) {
      const part = values[j];
      if (part === ';' || declarations.has(part) && j > i + 1) { stop = j; break; }
      if (part === '<') angles++;
      if (part === '>' && angles) angles--;
      if (!angles && part === ':') supertype = true;
      if (part === '(' && !angles && args === undefined && (fn || values[j - 1] !== ':')) {
        args = j;
        if (fn && j > i + 1) declare(j - 1, i);
      }
      if (part === '{') {
        if (!fn) members.add(j);
        if (!fn && !supertype) plainClasses.add(j);
        stop = end.get(j) ?? stop;
        break;
      }
      if (part === '=') { stop = expressionEnd(j + 1, stop); break; }
      j = end.get(j) ?? j;
    }
    if (args !== undefined) parameters(args, stop);
  }
  function resolve(name, at) {
    return bindings.get(name)?.findLast(item => item.start <= at && at < item.stop);
  }
  return { exported, declared, resolve, plainClasses };
}
