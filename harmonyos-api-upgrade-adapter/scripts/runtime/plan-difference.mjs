import { isDeepStrictEqual } from 'node:util';

// Show the first changed field without dumping a complete plan into the diagnostic.
export function firstDifference(expected, actual, field = '') {
  if (isDeepStrictEqual(expected, actual)) return null;
  if (expected && actual && typeof expected === 'object' && typeof actual === 'object' &&
      Array.isArray(expected) === Array.isArray(actual)) {
    for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
      const difference = firstDifference(expected[key], actual[key], field ? field + '.' + key : key);
      if (difference) return difference;
    }
  }
  const display = value => (JSON.stringify(value) ?? '<missing>').slice(0, 180);
  return { field, expected: display(expected), actual: display(actual) };
}
