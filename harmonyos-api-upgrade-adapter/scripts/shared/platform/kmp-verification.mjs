import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { sha256 } from '../io/fs-utils.mjs';
import { isKotlinScanFinding } from './source-types.mjs';
import { normalizeComparablePath, relativePathInside, samePath } from './paths.mjs';
import { apiLevelOf } from './version.mjs';

// A receipt can cover many rows, but a Kotlin row requires a complete chain for each of its ABIs.
export async function verifiedKotlinRows(state, rows, receipt, snapshots, evidence, missing = new Set()) {
  const { kmp, gradle, cwd } = receipt;
  const verified = new Set();
  const project = state.participant.physicalRoot ?? state.participant.projectRoot;
  const product = state.participant.inputs?.product ?? 'default';
  const target = apiLevelOf(state.progress?.value?.versions?.target);
  const compatible = apiLevelOf(state.progress?.value?.versions?.compatible);
  if (!rows.length || kmp?.status !== 'VERIFIED' || !kmp.packaged?.length || !project ||
      !samePath(project, cwd) || kmp.product !== product || target && kmp.target !== target ||
      compatible && kmp.compatible !== compatible || !(kmp.compatible >= 17) ||
      !samePath(gradle.cwd, path.dirname(cwd)) || !kmp.trace?.file) return verified;

  const traceBytes = await readFile(kmp.trace.file);
  if (sha256(traceBytes) !== kmp.trace.hash) throw new Error('Kotlin/Native 编译任务记录已变化');
  snapshots.push(kmp.trace);
  evidence.push(kmp.trace.file);
  const trace = JSON.parse(traceBytes);
  const inputs = new Map(receipt.inputBasis.files.map(item => [normalizeComparablePath(item.file), item.hash]));
  const publications = state.scanMetadata?.kmp?.artifacts ?? [];
  const proven = [];
  const packages = new Set();
  for (const item of kmp.packaged) {
    const output = trace.outputs.find(record => record.linkTask === item.linkTask && record.publishTask === item.publishTask &&
      record.abi === item.abi && record.module === item.module && record.hostModule === item.hostModule &&
      samePath(record.library, item.library) && samePath(record.gradle, item.gradle) &&
      samePath(record.hap, item.hap) && record.entry === item.entry);
    const link = trace.tasks[item.linkTask];
    if (!output || link?.role !== 'link' || !link.executed || trace.tasks[item.publishTask]?.role !== 'publish' ||
        !trace.tasks[item.publishTask].executed || !gradle.args.includes(item.publishTask) ||
        !link.outputs.some(out => samePath(out.file, item.gradle) && out.hash === item.gradleSha256) ||
        !receipt.artifacts?.some(out => samePath(out.file, item.hap) && out.hash === item.hapSha256) ||
        !publications.some(out => out.abi === item.abi && out.module === item.module &&
          out.path === relativePathInside(cwd, item.library))) continue;
    if (item.transform) {
      const stage = receipt[item.transform.stage];
      if (stage?.status !== 'SUCCEEDED' || stage.exitCode !== 0 || item.packagedSha256 !== item.transform.sha256 ||
          ![item.gradleSha256, item.packagedSha256].includes(item.hostSha256)) continue;
    } else if (item.gradleSha256 !== item.hostSha256 || item.hostSha256 !== item.packagedSha256) continue;
    if (!packages.has(item.hap)) {
      if (sha256(await readFile(item.hap)) !== item.hapSha256) throw new Error('KMP 验证使用的 HAP 已变化');
      snapshots.push({ file:item.hap, hash:item.hapSha256 });
      packages.add(item.hap);
    }
    const sources = new Map();
    for (const name of output.compiles) {
      const compile = trace.tasks[name];
      if (!compile?.executed || compile.role !== 'compile' || !name.endsWith(':' + output.compileName)) continue;
      for (const source of compile.sources) {
        const file = normalizeComparablePath(source.file);
        if (inputs.has(file) && inputs.get(file) === source.hash) {
          if (!sources.has(file)) sources.set(file, new Set());
          sources.get(file).add(name.slice(0, -output.compileName.length - 1));
        }
      }
    }
    proven.push({ abi: item.abi, sources, module: item.module, path: relativePathInside(cwd, item.library) });
  }
  for (const row of rows) {
    const binding = row.evidence?.kotlinBinding?.abis;
    if (!isKotlinScanFinding(row.evidence) || !row.physicalFile || !Array.isArray(binding) || !binding.length) continue;
    const abis = row.kotlinAbis ?? binding;
    const file = normalizeComparablePath(row.physicalFile);
    // Derive the required libraries from the scan, never from the subset supplied to the build.
    // For older scans without a graph, require every publication of the relevant ABI.
    const required = publications.filter(out => abis.includes(out.abi) &&
      (!Array.isArray(out.sourceModules) || out.sourceModules.includes(row.kotlinModule)));
    const covered = proven.filter(item => row.kotlinModule
      ? item.sources.get(file)?.has(row.kotlinModule) : item.sources.has(file));
    const absent = required.filter(out => !covered.some(item =>
      item.module === out.module && item.abi === out.abi && item.path === out.path));
    for (const out of absent) missing.add([out.module, out.abi, out.path].join(' · '));
    if (!absent.length && binding.every(abi => abis.includes(abi)) && abis.every(abi => required.some(out => out.abi === abi)))
      verified.add(row.rowId);
  }
  return verified;
}
