const scene = 'harmonyos-api-adapter';
const prefix = `kms-rag/${scene}/`;

export function documentKey(name) {
  if (typeof name !== 'string' || name.trim() !== name || /[\r\n\0]/.test(name)) return null;
  return name.startsWith(prefix) && name.length > prefix.length ? name.slice(prefix.length) : null;
}

export async function searchDocuments(call, query, matches) {
  const hits = await call('search', ['--query', query, '--scene-name', scene]);
  const identifiers = new Map();
  for (const hit of hits) {
    const key = documentKey(hit?.parent);
    if (!key || identifiers.has(key)) continue;
    // Only compare the filename. Directories and fragments remain part of the document identity.
    const stem = key.split('/').at(-1).replace(/#\d+$/, '').replace(/\.md$/i, '').toLowerCase();
    if (stem && matches(stem)) identifiers.set(key, hit.parent);
  }
  return identifiers;
}
