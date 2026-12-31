import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { readScanInput } from '../format/scan-input.mjs';
import { parseJson5 } from '../format/json5.mjs';
import { hyperlinkUrl, titleText } from '../format/csv.mjs';
import { projectModules, sourceLocation, relativeSource } from './source-scope.mjs';
import { isKotlinScanFinding } from './source-types.mjs';
import { comparableCodeLocation, normalizeComparablePath, parseCodeLocation, samePath } from './paths.mjs';
import { requireScanMode } from './scan-mode.mjs';

export { titleText } from '../format/csv.mjs';

function publicationKeys(artifacts, module, abis) {
  return artifacts.filter(out => abis.includes(out.abi) && Array.isArray(out.sourceModules) && out.sourceModules.includes(module))
    .map(out => JSON.stringify([out.module, out.abi, out.path])).sort();
}

function evidenceRows(scan, mode, headers, rows) {
  if (!scan) return rows;
  if (scan.mode !== mode) throw new Error('扫描 JSON 模式与 --mode 不匹配');
  const projected = mode === 'deprecated' && Array.isArray(scan.actionGroups)
    ? scan.actionGroups.map(group => ({ ...group.occurrences?.[0], 'Action Type': group.actionType,
      'Policy ID': group.policyId, 'Occurrence Count': group.occurrenceCount, 'Trigger Evidence': group.triggerEvidence }))
    : scan.findings?.filter(row => row.includedInCsv !== false);
  if (!Array.isArray(projected) || projected.length !== rows.length) throw new Error('CSV 与扫描 JSON 导出行数不匹配');
  // Scanner preserves upgrade finding order and deprecated actionGroups order.
  for (let i = 0; i < rows.length; i++) if (headers.some(h => String(projected[i][h] ?? '') !== rows[i][h]
    && !(mode === 'deprecated' && h === 'Title' && titleText(projected[i][h]) === rows[i][h])))
    throw new Error(`CSV 与扫描 JSON 可见字段或重复行序不匹配: 逻辑行 ${i + 1}`);
  return projected;
}

// A bridge helper can be part of a route without producing any CSV row.
// Only offer files present in both compilation scopes with the same ABI set.
function verifiedKotlinInputs(kmp, files) {
  const inputs = new Map();
  for (const item of Array.isArray(kmp?.files) ? kmp.files : []) {
    if (typeof item?.path !== 'string' || !Array.isArray(item.abis)) continue;
    const alias = item.rootAlias ?? kmp.root?.alias;
    const key = alias + '/' + item.path;
    const current = files.get(key);
    if (!current || current.changed || current.abis.length !== item.abis.length ||
        !current.abis.every(abi => item.abis.includes(abi))) continue;
    inputs.set(comparableCodeLocation(key), { physicalFile: current.file, kotlinModule: current.module });
  }
  return inputs;
}

export async function inspectScan(scanBytes, { mode, projectPath, scanJson = null, encoding = 'utf-8', includeKotlinInputs = false }) {
  requireScanMode(mode);
  const input = readScanInput(scanBytes, { encoding });
  for (const header of ['Code Location', 'Title', 'Changed in SDK'])
    if (!input.headers.includes(header)) throw new Error(`原始扫描表缺少 ${header} 列`);
  const root = await realpath(path.resolve(projectPath));
  const profile = parseJson5(await readFile(path.join(root, 'build-profile.json5'), 'utf8'));
  const modules = await projectModules(root, profile);
  // RNOH business/JS-layer findings live in the sibling JS project recorded by the scanner.
  const rnohRoot = typeof scanJson?.rnoh?.jsRoot === 'string'
    ? await realpath(path.resolve(root, scanJson.rnoh.jsRoot)).catch(() => null) : null;
  const locationModules = rnohRoot ? [...modules, { name: '', root: rnohRoot, relativeRoot: scanJson.rnoh.jsRoot }] : modules;
  const evidence = evidenceRows(scanJson, mode, input.headers, input.rows);
  const kotlinFiles = new Map();
  const kmp = scanJson?.kmp;
  if (mode === 'upgrade' && kmp && evidence.some(isKotlinScanFinding)) {
    const { discoverKmpSources, KMP_ROOT_ALIAS } = await import('./kmp-sources.mjs');
    // The scan JSON locates rows. Reconfirm the consumer, Gradle producer and physical source files.
    const model = kmp.model;
    const modelOptions = model && typeof model.path === 'string' && !/[:\\]/.test(model.path) &&
      model.path.split('/').every(part => part && part !== '.' && part !== '..') &&
      /^[a-f0-9]{64}$/.test(model.sha256 ?? '') && profile.app?.products?.some(product => product.name === model.hostProduct)
      ? { modelFile: path.join(path.dirname(root), ...model.path.split('/')), expectedModelSha256: model.sha256,
        hostProduct: model.hostProduct } : null;
    const native = kmp.nativeContext;
    const nativeOptions = native && profile.app?.products?.some(product => product.name === native.hostProduct) &&
      (!model || model.hostProduct === native.hostProduct) && Array.isArray(native.records)
      ? { hostProduct: native.hostProduct, nativeBuilds: native.records } : {};
    const scope = !model || modelOptions
      ? await discoverKmpSources(root, modules, undefined, { ...nativeOptions, ...modelOptions }).catch(() => null) : null;
    const recorded = Array.isArray(kmp.roots) ? kmp.roots : kmp.root?.alias === KMP_ROOT_ALIAS ? [kmp.root] : [];
    const verified = new Map();
    const hasGraph = Array.isArray(kmp.artifacts) && kmp.artifacts.some(out => Array.isArray(out?.sourceModules));
    for (const sourceRoot of scope?.roots ?? []) {
      const entries = recorded.filter(entry => entry?.alias === sourceRoot.alias);
      if (entries.length === 1 && entries[0].relativePath === relativeSource(root, sourceRoot.moduleRoot) &&
          (entries[0].module === sourceRoot.id || !kmp.roots && entries[0].module === undefined))
        verified.set(sourceRoot.alias, sourceRoot);
    }
    for (const { file, rootAlias, abis } of scope?.files ?? []) {
      const current = verified.get(rootAlias);
      if (current) {
        const module = current.id;
        const changed = hasGraph && JSON.stringify(publicationKeys(kmp.artifacts, module, abis)) !==
          JSON.stringify(publicationKeys(scope.artifacts, module, abis));
        kotlinFiles.set(rootAlias + '/' + relativeSource(current.moduleRoot, file),
          { file, abis, module, changed, cpfVersions: current.cpfVersions });
      }
    }
  }
  const groups = new Map(), physicalFiles = new Set(), workUnits = new Set();
  const locations = new Set();
  const rows = [];
  for (let i = 0; i < input.rows.length; i++) {
    const cells = input.rows[i], source = evidence[i], rowId = input.rowIds[i];
    const ruleId = source['Rule ID'] || null, sourceReference = source['Source Reference'] || null;
    const version = cells['Changed in SDK'];
    const identity = (ruleId || sourceReference) && version ? JSON.stringify([ruleId || sourceReference, version]) : null;
    const item = { rowId, logicalRow: i + 1, cells, evidence: scanJson ? source : null, title: titleText(cells.Title),
      titleUrl: hyperlinkUrl(cells.Title) ?? hyperlinkUrl(source.Title),
      ruleId, sourceReference, version, identity, physicalFile: null, line: null, column: null, gaps: [] };
    // 旧 SDK 声明可能早于变更清单。保留原分组身份，避免重排历史任务的行和批准范围。
    const sdk = source.sdkEvidence;
    const verifiedDeclaration = mode === 'deprecated' && scanJson && !version && sdk?.symbolId &&
      sdk.symbolId === source['API Symbol ID'] && Number.isInteger(sdk.deprecatedSince) && sdk.deprecatedSince > 0 &&
      sdk.deprecatedSince === source['Deprecated Since'] && sdk.declaration === cells['Api Definition'];
    if (!identity && !verifiedDeclaration) item.gaps.push('缺少可验证的规则身份或精确版本');
    try {
      const kotlin = isKotlinScanFinding(source) ||
        (cells.Language === 'Kotlin' && /^kmp-root-[1-9]\d*\//.test(cells['Code Location']));
      const parsed = kotlin ? parseCodeLocation(cells['Code Location']) : null;
      const loc = kotlin ? { ...parsed, absolutePath: kotlinFiles.get(parsed.file)?.file }
        : sourceLocation(root, locationModules, cells['Code Location']);
      if (kotlin && (!loc.absolutePath || !isKotlinScanFinding(source) ||
          source['Detection Source'] === 'KOTLIN_CINTEROP_STATIC' && !kmp?.model))
        throw new Error('Kotlin 代码位置缺少已确认的鸿蒙编译输入');
      if (kotlin) {
        const current = kotlinFiles.get(parsed.file);
        if (current.changed) throw new Error('Kotlin 源码对应的共享库发布关系已变化，需重新扫描');
        item.kotlinModule = current.module;
        item.kotlinAbis = current.abis;
        if (source.kotlinBinding?.abis?.some(abi => !current.abis.includes(abi)))
          throw new Error('Kotlin 调用的 ABI 与实际编译范围不一致');
      }
      if (source['Detection Source'] === 'KOTLIN_CPF_STATIC') {
        const recorded = source.kotlinBinding;
        const current = kotlinFiles.get(parsed.file);
        const releases = Array.isArray(kmp.cpf?.releases) ? kmp.cpf.releases : [kmp.cpf];
        if (!recorded?.abis?.length || recorded.abis.some(abi => {
          const origin = recorded.origin?.find(item => item.abi === abi);
          const version = origin?.version ?? recorded.version;
          const digest = origin?.archiveSha256 ?? recorded.archiveSha256;
          return !version || !digest || !current?.abis?.includes(abi) || current.cpfVersions?.[abi] !== version ||
            !releases.some(release => release?.version === version && release.archiveSha256 === digest && release.abis?.includes(abi));
        })) throw new Error('Kotlin 调用的 CPF 发行版或 ABI 与扫描依据不一致');
      }
      const physicalFile = await realpath(loc.absolutePath);
      if (kotlin && !samePath(loc.absolutePath, physicalFile))
        throw new Error('Kotlin 代码位置的物理路径发生变化');
      item.line = loc.line; item.column = loc.column;
      item.physicalFile = physicalFile;
      if (!(await stat(item.physicalFile)).isFile()) throw new Error('代码位置不是文件');
      const key = normalizeComparablePath(item.physicalFile);
      physicalFiles.add(key);
      locations.add(JSON.stringify([key, item.line, item.column]));
      if (identity) workUnits.add(JSON.stringify([identity, key]));
    } catch (error) {
      item.physicalFile = null;
      item.gaps.push(`代码位置无法解析到物理文件: ${error.code ?? error.message}`);
      locations.add(cells['Code Location']);
    }
    const groupKey = identity ?? `unknown:${rowId}`;
    const group = groups.get(groupKey) ?? { identity, ruleId, sourceReference, version,
      titles: [], rowIds: [], rowCount: 0, files: new Map() };
    if (!group.titles.includes(item.title)) group.titles.push(item.title);
    group.rowIds.push(rowId); group.rowCount++;
    if (item.physicalFile) {
      const key = normalizeComparablePath(item.physicalFile);
      const file = group.files.get(key) ?? { path: item.physicalFile, rowIds: [], codeLocations: [] };
      file.rowIds.push(rowId);
      if (!file.codeLocations.includes(cells['Code Location'])) file.codeLocations.push(cells['Code Location']);
      group.files.set(key, file);
    }
    groups.set(groupKey, group); rows.push(item);
  }
  const fileGap = rows.some(row => !row.physicalFile), identityGap = rows.some(row => !row.identity);
  return { mode, sha256: input.sha256, encoding: input.encoding, bom: input.bom, headers: input.headers, rows,
    ...(includeKotlinInputs ? { kotlinInputs: verifiedKotlinInputs(kmp, kotlinFiles) } : {}),
    statistics: { rowCount: rows.length, codeLocationCount: locations.size,
      physicalFileCount: fileGap ? null : physicalFiles.size, ruleCount: identityGap ? null : groups.size,
      workUnitCount: fileGap || identityGap ? null : workUnits.size, unresolvedRowCount: rows.filter(r => r.gaps.length).length },
    groups: [...groups.values()].map(g => ({ ...g, files: [...g.files.values()] })) };
}
