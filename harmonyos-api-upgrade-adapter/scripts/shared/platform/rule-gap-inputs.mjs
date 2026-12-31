import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { listFiles, sha256 } from '../io/fs-utils.mjs';
import { parseJson5 } from '../format/json5.mjs';
import { inside, overlaps, sourceDirectoryAllowed } from './source-scope.mjs';
import { compareConfigurationVersions } from './version.mjs';

// This is a change detector, not an impact assessment. Keep explicit evidence files as well.
const signals = {
  SD2025020721034: /\bbindSheet\b|\bSheetOptions\b/,
  '328': /supportWindowModes?/i,
  SD2026032368425: /\bWeb\s*\(|webview|arkweb|\bWebController\b/i,
};

export async function gapScopeInputs(participant, scope, candidates) {
  const root = participant.physicalRoot ?? participant.projectRoot;
  const roots = scope?.roots?.length ? scope.roots : [root];
  const dirs = scope?.scanDirs ?? [];
  const result = new Map(candidates.map(({changeId}) => [changeId, []]));
  const files = new Set();
  const allowed = file => sourceDirectoryAllowed(root, file, scope);
  for (const dir of roots) {
    const found = await listFiles(dir, file => (/\.(?:ets|ts|js)$/i.test(file) || path.basename(file) === 'module.json5')
      && (!dirs.length || dirs.some(d => inside(d,file))) && allowed(file),
    directory => (!dirs.length || dirs.some(d => overlaps(d,directory))) && allowed(directory), {allowMissing:true});
    for (const file of found) files.add(file);
  }
  // A directory-scoped scan can still depend on its enclosing module's window policy.
  if (result.has('328')) for (const mod of scope?.modules ?? []) {
    if (scope.selectedModules?.includes(mod.name)) {
      const file = path.join(mod.root, 'src', 'main', 'module.json5');
      if (allowed(file)) files.add(file);
    }
  }
  const queue = [...files].sort();
  for (let i = 0; i < queue.length; i += 16) {
    const batch = queue.slice(i, i + 16);
    const bytes = await Promise.all(batch.map(file => readFile(file).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    })));
    for (const [j,file] of batch.entries()) {
      if (!bytes[j]) continue;
      const text = bytes[j].toString('utf8');
      for (const [id, inputs] of result) {
        if (path.basename(file) === 'module.json5' ? id === '328' : signals[id].test(text))
          inputs.push({file,hash:sha256(bytes[j])});
      }
    }
  }
  return result;
}

// Keep the exact original hash. Only an explicitly planned change on this product
// may also match the predicted post-upgrade profile. Unknown inputs fail closed.
export function plannedProfileHash(bytes, productName, versions, to) {
  if (!versions?.oldTarget || !versions.target || !to) return;
  try {
    const profile = parseJson5(bytes.toString('utf8'));
    const products = profile.app.products.filter(p => p.name === productName);
    if (products.length !== 1 || !products[0].targetSdkVersion
      || compareConfigurationVersions(products[0].targetSdkVersion, versions.oldTarget) !== 0
      || compareConfigurationVersions(versions.target, to) !== 0) return;
    products[0].targetSdkVersion = versions.target;
    return sha256(JSON.stringify(profile));
  } catch { return undefined; }
}

export function matchesPlannedProfile(bytes, expected) {
  if (!expected || !bytes) return false;
  try { return sha256(JSON.stringify(parseJson5(bytes.toString('utf8')))) === expected; }
  catch { return false; }
}
