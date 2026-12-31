import { isDeepStrictEqual } from 'node:util';

// Ratios are relative to the actual target bounds. Exclude endpoints where rounding is ambiguous.
function inDifferenceBand(probe, x, y) {
  if (!probe || !['x', 'y'].includes(probe.axis) || typeof probe.basis !== 'string' || !probe.basis.trim()) return false;
  if (![x, y].every(v => Number.isFinite(v) && v >= -0.25 && v <= 1.25)) return false;
  const ranges = [probe.originalRange, probe.changedRange];
  if (!ranges.every(range => Array.isArray(range) && range.length === 2 &&
    range.every(Number.isFinite) && range[0] < range[1])) return false;
  const [value, cross] = probe.axis === 'x' ? [x, y] : [y, x];
  return cross > 0 && cross < 1 && ranges.every(range => !range.includes(value)) &&
    ranges.filter(([lo, hi]) => lo < value && value < hi).length === 1;
}

export function distinguishesHitRegions(actions, probe) {
  return Array.isArray(actions) && actions.some(({ op, args = [] }) =>
    op === 'click_at' && inDifferenceBand(probe, args[1], args[2]));
}

export function hasMeasuredHit(actions, probe, touches) {
  return Array.isArray(touches) && touches.some(touch => {
    if (!Array.isArray(touch?.bounds) || touch.bounds.length !== 4 || !touch.bounds.every(Number.isFinite) ||
      !Array.isArray(touch.pixel) || touch.pixel.length !== 2 || !touch.pixel.every(Number.isInteger)) return false;
    const [l, t, r, b] = touch.bounds, [px, py] = touch.pixel;
    if (!(r > l && b > t && inDifferenceBand(probe, (px - l) / (r - l), (py - t) / (b - t)))) return false;
    return actions.some(({ op, args = [] }) => op === 'click_at' && inDifferenceBand(probe, args[1], args[2]) &&
      isDeepStrictEqual(args[0], touch.locator) && isDeepStrictEqual(args[3] ?? null, touch.scope ?? null) &&
      isDeepStrictEqual(args.slice(1, 3), touch.relative) &&
      Math.abs(px - (l + (r - l) * args[1])) <= 0.5 && Math.abs(py - (t + (b - t) * args[2])) <= 0.5);
  });
}
