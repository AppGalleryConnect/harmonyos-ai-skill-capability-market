// Blank comments while keeping line numbers, so commented-out code is not reported as a usage.
export function codeLines(text) {
  let block = false;
  return text.replace(/\r\n?/g, '\n').split('\n').map(raw => {
    let line = '', i = 0;
    while (i < raw.length) {
      if (block) { const end = raw.indexOf('*/', i); if (end < 0) { i = raw.length; break; } block = false; i = end + 2; continue; }
      const start = raw.indexOf('/*', i);
      if (start < 0) { line += raw.slice(i); break; }
      line += raw.slice(i, start); block = true; i = start + 2;
    }
    return /^\s*\/\//.test(line) ? '' : line;
  });
}
