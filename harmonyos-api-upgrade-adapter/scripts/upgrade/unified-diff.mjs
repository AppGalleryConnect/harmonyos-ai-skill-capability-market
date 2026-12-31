// Compare complete lines, including their original terminators, so the patch preserves bytes.
function lines(bytes) {
  return bytes?.toString('latin1').match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

function backtrack(before, after, trace) {
  let x = before.length;
  let y = after.length;
  const edits = [];
  for (let distance = trace.length - 1; distance >= 0; distance--) {
    const frontier = trace[distance];
    const diagonal = x - y;
    const down = diagonal === -distance || (diagonal !== distance && frontier.get(diagonal - 1) < frontier.get(diagonal + 1));
    const previousDiagonal = down ? diagonal + 1 : diagonal - 1;
    const previousX = frontier.get(previousDiagonal);
    const previousY = previousX - previousDiagonal;
    while (x > previousX && y > previousY) {
      edits.push([' ', before[--x]]);
      y--;
    }
    if (distance > 0) edits.push(down ? ['+', after[--y]] : ['-', before[--x]]);
  }
  return edits.reverse();
}

function prefixLengths(before, after) {
  const lengths = new Uint32Array(after.length + 1);
  for (const line of before) {
    let diagonal = 0;
    for (let index = 1; index <= after.length; index++) {
      const previous = lengths[index];
      lengths[index] = line === after[index - 1] ? diagonal + 1 : Math.max(lengths[index - 1], previous);
      diagonal = previous;
    }
  }
  return lengths;
}

function matchingBoundary(before, after, midpoint) {
  const forward = prefixLengths(before.slice(0, midpoint), after);
  const backward = prefixLengths(before.slice(midpoint).reverse(), after.toReversed());
  let split = 0;
  for (let index = 1; index <= after.length; index++) {
    if (forward[index] + backward[after.length - index] > forward[split] + backward[after.length - split]) split = index;
  }
  return split;
}

// Preserve unchanged lines even when a large rewrite exceeds the Myers trace limit.
function alignInLinearSpace(before, after, edits) {
  if (before.length <= 1 || !after.length) {
    const match = before.length === 1 ? after.indexOf(before[0]) : -1;
    if (match < 0) for (const line of before) edits.push(['-', line]);
    for (const [index, line] of after.entries()) edits.push([index === match ? ' ' : '+', line]);
    return;
  }
  const midpoint = Math.floor(before.length / 2);
  const split = matchingBoundary(before, after, midpoint);
  alignInLinearSpace(before.slice(0, midpoint), after.slice(0, split), edits);
  alignInLinearSpace(before.slice(midpoint), after.slice(split), edits);
}

function changedLines(before, after) {
  if (!before.length || !after.length) {
    return [...before.map(line => ['-', line]), ...after.map(line => ['+', line])];
  }

  // Myers line diff. Bound the retained trace for large rewrites.
  const frontier = new Map([[1, 0]]);
  const trace = [];
  const limit = Math.min(before.length + after.length, 512);
  for (let distance = 0; distance <= limit; distance++) {
    trace.push(new Map(frontier));
    for (let diagonal = -distance; diagonal <= distance; diagonal += 2) {
      const down = diagonal === -distance || (diagonal !== distance && frontier.get(diagonal - 1) < frontier.get(diagonal + 1));
      let x = down ? frontier.get(diagonal + 1) : frontier.get(diagonal - 1) + 1;
      let y = x - diagonal;
      while (x < before.length && y < after.length && before[x] === after[y]) { x++; y++; }
      if (x >= before.length && y >= after.length) return backtrack(before, after, trace);
      frontier.set(diagonal, x);
    }
  }
  const edits = [];
  alignInLinearSpace(before, after, edits);
  return edits;
}

function lineEdits(before, after) {
  const common = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < common && before[prefix] === after[prefix]) prefix++;
  let suffix = 0;
  while (suffix < common - prefix && before[before.length - suffix - 1] === after[after.length - suffix - 1]) suffix++;
  return [
    ...before.slice(0, prefix).map(line => [' ', line]),
    ...changedLines(before.slice(prefix, before.length - suffix), after.slice(prefix, after.length - suffix)),
    ...before.slice(before.length - suffix).map(line => [' ', line]),
  ];
}

function hunks(edits) {
  const ranges = [];
  for (const [index, [kind]] of edits.entries()) {
    if (kind === ' ') continue;
    const start = Math.max(0, index - 3);
    const end = Math.min(edits.length, index + 4);
    const previous = ranges.at(-1);
    if (previous && start <= previous.end) previous.end = end;
    else ranges.push({ start, end });
  }
  let oldLine = 0;
  let newLine = 0;
  let cursor = 0;
  return ranges.map(({ start, end }) => {
    while (cursor < start) {
      oldLine++; newLine++; cursor++;
    }
    const span = edits.slice(start, end);
    const oldCount = span.filter(([kind]) => kind !== '+').length;
    const newCount = span.filter(([kind]) => kind !== '-').length;
    const header = `@@ -${oldLine + Number(oldCount > 0)},${oldCount} +${newLine + Number(newCount > 0)},${newCount} @@\n`;
    oldLine += oldCount;
    newLine += newCount;
    cursor = end;
    return header + span.map(([kind, line]) => kind + line + (line.endsWith('\n') ? '' : '\n\\ No newline at end of file\n')).join('');
  }).join('');
}

function quotePath(file) {
  if (!/[\s"\\\x00-\x1f\x7f]/.test(file)) return file;
  return '"' + file.replace(/["\\\x00-\x1f\x7f]/g, char => char === '"' || char === '\\'
    ? '\\' + char : '\\' + char.charCodeAt(0).toString(8).padStart(3, '0')) + '"';
}

export function unifiedDiff(file, before, after) {
  const oldPath = quotePath('a/' + file);
  const newPath = quotePath('b/' + file);
  const oldLabel = before === null ? '/dev/null' : oldPath;
  const newLabel = after === null ? '/dev/null' : newPath;
  const header = `diff --git ${oldPath} ${newPath}\n`;
  const mode = before === null ? 'new file mode 100644\n' : after === null ? 'deleted file mode 100644\n' : '';
  if (before?.includes(0) || after?.includes(0))
    return Buffer.from(header + mode + `Binary files ${oldLabel} and ${newLabel} differ\n`);
  const body = hunks(lineEdits(lines(before), lines(after)));
  if (!body) return Buffer.from(header + mode);
  return Buffer.concat([Buffer.from(header + mode + `--- ${oldLabel}\n+++ ${newLabel}\n`), Buffer.from(body, 'latin1')]);
}
