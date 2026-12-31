// Explicit intervals only. Gaps in host timestamps never imply active execution.
export function unionMs(spans) {
  let end = -Infinity, total = 0;
  for (const [a, b] of spans.sort(([a], [b]) => a - b)) {
    total += Math.max(0, b - Math.max(a, end));
    end = Math.max(end, b);
  }
  return total;
}

export function summarizeTiming(intervals) {
  if (!Array.isArray(intervals)) throw new Error('耗时输入需要区间数组');
  const groups = new Map(), all = [], anomalies = [], unknown = [];
  const time = x => typeof x === 'string' ? Date.parse(x) : Number.isFinite(x) ? x : NaN;
  for (const [index, item] of intervals.entries()) {
    const { phase, startedAt, finishedAt, timeoutMs } = item;
    if (typeof phase !== 'string' || !phase.trim()) throw new Error('区间缺少阶段名称');
    const start = time(startedAt), end = time(finishedAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
      unknown.push(index);
      continue;
    }
    const span = [start, end];
    all.push(span);
    if (timeoutMs > 0 && end - start > timeoutMs) {
      anomalies.push({ index, phase, durationMs: end - start, timeoutMs });
      continue;
    }
    if (!groups.has(phase)) groups.set(phase, []);
    groups.get(phase).push(span);
  }
  return { recordedMs: all.length ? unionMs(all) : null,
    phaseMs: Object.fromEntries([...groups].map(([phase, spans]) => [phase, unionMs(spans)])),
    anomalies, unknown };
}
