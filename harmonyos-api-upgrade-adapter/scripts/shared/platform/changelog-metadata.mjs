export function validTimestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value)
    || !Number.isFinite(Date.parse(value))) return false;
  const date = value.slice(0, 10);
  return new Date(date).toISOString().slice(0, 10) === date;
}

export function changelogMetadataRange(lines, expectedTitle) {
  const offset = lines[0]?.startsWith('# ') ? 2 : 0;
  if (offset && (lines[1]?.trim() !== '' || (expectedTitle && lines[0] !== '# ' + expectedTitle))) return null;
  if (lines[offset] !== '**基本信息**' || lines[offset + 1]?.trim() !== ''
    || !/^```[ \t]*json[ \t]*$/.test(lines[offset + 2] ?? '')) return null;
  const start = offset + 3;
  const end = lines.findIndex((line, i) => i >= start && /^```[ \t]*$/.test(line));
  return end >= start ? { start, end } : null;
}

// The block contains a flat mapping with scalar values. Reject duplicate
// keys and unexpected structures before trusting adaptation flags.
export function readChangelogMetadata(lines) {
  const range = changelogMetadataRange(lines);
  if (!range) return null;
  const fields = new Map();
  for (const line of lines.slice(range.start, range.end)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const match = line.match(/^([A-Za-z]\w*):[ \t]+(.+?)\s*$/);
    if (!match || fields.has(match[1])) return null;
    let value;
    try { value = /^(?:true|True|TRUE)(?:[ \t]+#.*)?$/.test(match[2]) ? true : JSON.parse(match[2]); }
    catch { return null; }
    if (typeof value === 'object' && value !== null) return null;
    fields.set(match[1], value);
  }
  if (lines[0].startsWith('# ') && lines[0] !== '# ' + fields.get('title')) return null;
  return fields;
}
