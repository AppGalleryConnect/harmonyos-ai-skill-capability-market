import { readFile } from 'node:fs/promises';
import { sha256 } from '../../shared/io/fs-utils.mjs';
import { discoverKmpSources } from '../../shared/platform/kmp-sources.mjs';
import { KMP_TARGET_ABIS } from '../../shared/platform/kmp-model.mjs';
import { kotlinTokens } from '../../shared/platform/kotlin-source.mjs';
import { relativeSource } from '../../shared/platform/source-scope.mjs';
import { failure } from './entry.mjs';
import { cpfPlatformRules, cpfSourceReferences } from './cpf-platform.mjs';
import { kotlinNames } from './kotlin-names.mjs';
import { arkTsBridgeCalls, cinteropBindings, declaresCFunction, sdkHeaders } from './interop.mjs';

const LIMITATION = '静态补扫的边界包括动态分发、复杂类型传播和依赖内部调用。';

function directiveEnd(tokens, source, start) {
  let end = start + 1;
  while (end < tokens.length &&
    !source.slice(tokens[end - 1].end, tokens[end].start).includes('\n') && tokens[end].value !== ';') end++;
  return end;
}

function kotlinFile(source) {
  const tokens = kotlinTokens(source, { expandTemplates: true }), imports = new Map(), body = [];
  let packageName = '';
  for (let i = 0; i < tokens.length; i++) {
    const start = tokens[i].value;
    if (!['package', 'import'].includes(start)) { body.push(tokens[i]); continue; }
    const end = directiveEnd(tokens, source, i);
    if (start === 'import') {
      const words = tokens.slice(i + 1, end).map(token => token.value);
      const aliasIndex = words.indexOf('as');
      const imported = words.slice(0, aliasIndex < 0 ? words.length : aliasIndex).join('');
      const alias = aliasIndex === -1 ? imported.split('.').at(-1) : words[aliasIndex + 1];
      if (!imports.has(alias)) imports.set(alias, new Set());
      imports.get(alias).add(imported);
    } else packageName = tokens.slice(i + 1, end).map(token => token.value).join('');
    i = end - 1;
  }
  return { body, imports, packageName, names: kotlinNames(body, source) };
}

function findCalls({ body, imports, names }, bindings) {
  const aliases = new Map();
  for (const [alias, paths] of imports) {
    if (paths.size !== 1) continue;
    const name = [...paths][0];
    if (bindings.has(name)) aliases.set(alias, name);
  }
  const calls = [];
  for (let i = 0; i < body.length; i++) {
    if (body[i + 1]?.value !== '(' || names.declared.has(i)) continue;
    const { value, start } = body[i];
    const previous = body[i - 1]?.value;
    if (previous === '.') {
      let first = i;
      while (body[first - 1]?.value === '.' && /^[A-Za-z_]\w*$/.test(body[first - 2]?.value ?? '')) first -= 2;
      if (['.', 'fun', '@', ':'].includes(body[first - 1]?.value)) continue;
      const name = body.slice(first, i + 1).map(token => token.value).join('');
      if (!bindings.has(name)) continue;
      const receiver = body[first].value;
      if (!imports.has(receiver) && !names.resolve(receiver, i)) calls.push({ name, start, binding: 'QUALIFIED' });
    } else if (aliases.has(value) && !names.resolve(value, i) && !['@', ':'].includes(previous)) {
      calls.push({ name: aliases.get(value), start, binding: 'EXPLICIT_IMPORT' });
    }
  }
  return calls;
}

export function findPosixCalls(source, symbols) {
  const names = new Set([...symbols.keys()].map(name => 'platform.posix.' + name));
  return findCalls(kotlinFile(source), names).map(call => ({ ...call, name: call.name.split('.').at(-1) }));
}

function posixRules(rules) {
  const eligible = new Map();
  for (const rule of rules) {
    for (const api of rule.affectedApis ?? []) {
      const name = api.interfaceName;
      const header = api.completePath?.match(/\/musl\/ndk_musl_include\/((?:[A-Za-z0-9_]+\/)*[A-Za-z0-9_]+\.h)$/)?.[1];
      if (String(api.implementLanguage).toLowerCase() !== 'c' || api.interfaceType !== 'method' ||
          !header || !/^[A-Za-z_]\w*$/.test(name ?? '')) continue;
      const qualified = 'platform.posix.' + name;
      if (!eligible.has(qualified)) eligible.set(qualified, []);
      eligible.get(qualified).push({ rule, api, header });
    }
  }
  return eligible;
}

function location(filePath, source, offset) {
  const line = 1 + (source.slice(0, offset).match(/\n/g)?.length ?? 0);
  const column = offset - source.lastIndexOf('\n', offset - 1);
  return `${filePath}:${line}:${column}`;
}

export { scanKmp } from './entry.mjs';

export async function scanKotlin({ project, modules, scope, rules, toolchain, signal, options, js, jsGaps }) {
  const gaps = new Set([...scope.gaps, ...jsGaps]), matches = [], sourceHashes = new Map();
  const headerInputs = new Map(), bridgeCandidates = [];
  const readHeader = sdkHeaders(toolchain, headerInputs);
  const posix = posixRules(rules);
  const interop = await cinteropBindings(scope, rules, readHeader, gaps, signal);
  const namesByRoot = new Map(scope.roots.map(root => [root.alias,
    new Set([...posix.keys(), ...(interop.get(root.alias)?.keys() ?? [])])]));
  if (posix.size && !toolchain.sdkFamilies?.openharmony)
    gaps.add('缺少 OpenHarmony C SDK 头文件范围，无法核对 Kotlin POSIX 绑定');
  const roots = new Map(scope.roots.map(root => [root.alias, {
    alias: root.alias, module: root.id, targets: root.targets, scannedFileCount: 0,
    relativePath: relativeSource(project.root, root.moduleRoot),
    ...(root.cpfVersions ? { cpfVersions: root.cpfVersions } : {}),
  }]));
  const modulePaths = new Map(scope.roots.map(root => [root.alias, root.moduleRoot]));
  const cpfInputs = new Map();
  const cpf = await cpfPlatformRules(rules, readHeader, cpfInputs, scope.roots);
  signal.throwIfAborted();
  const files = [], sources = [], declarationsByPackage = new Map();
  for (const item of scope.files) {
    signal.throwIfAborted();
    const sourceBytes = await readFile(item.file, { signal });
    sourceHashes.set(item.file, sha256(sourceBytes));
    const text = sourceBytes.toString('utf8');
    const filePath = relativeSource(modulePaths.get(item.rootAlias), item.file);
    roots.get(item.rootAlias).scannedFileCount++;
    files.push({ path: filePath, abis: item.abis, ...(roots.size > 1 ? { rootAlias: item.rootAlias } : {}) });
    const parsed = kotlinFile(text);
    const sourcePath = item.rootAlias + '/' + filePath;
    sources.push({ item, text, parsed, sourcePath });
    if (!declarationsByPackage.has(parsed.packageName)) declarationsByPackage.set(parsed.packageName, new Map());
    const byAbi = declarationsByPackage.get(parsed.packageName);
    for (const abi of item.abis) {
      if (!byAbi.has(abi)) byAbi.set(abi, new Set());
      for (const name of parsed.names.exported) byAbi.get(abi).add(name);
    }
  }
  for (const { item, text, parsed, sourcePath } of sources) {
    signal.throwIfAborted();
    const seen = new Set(), posixLocations = new Set();
    const occurrence = (where, rule, api) => JSON.stringify([where, rule.ruleId, rule.changedInSdk, api.interfaceName, api.methodDefinition]);
    for (const call of findCalls(parsed, namesByRoot.get(item.rootAlias))) {
      const codeLocation = location(sourcePath, text, call.start);
      const base = { codeLocation, binding: call.binding, name: call.name };
      if (posix.has(call.name)) {
        for (const entry of posix.get(call.name)) {
          if (declaresCFunction(await readHeader('openharmony', entry.header), entry.api.interfaceName)) {
            matches.push({ ...entry, ...base, abis: item.abis, detectionSource: 'KOTLIN_POSIX_STATIC' });
            seen.add(occurrence(codeLocation, entry.rule, entry.api));
            posixLocations.add(codeLocation + ':' + call.name);
          } else gaps.add(`${codeLocation} 的 ${call.name} 缺少头文件声明证据`);
        }
        continue;
      }
      const entries = interop.get(item.rootAlias).get(call.name).filter(entry => item.abis.includes(entry.abi));
      const verifiedAbis = item.abis.filter(abi => {
        const bindings = entries.filter(entry => entry.abi === abi)
          .map(entry => JSON.stringify([entry.definition, entry.declarations, entry.family, entry.header]));
        return new Set(bindings).size === 1;
      });
      if (verifiedAbis.length < item.abis.length)
        gaps.add(`${codeLocation} 的 ${call.name} 在部分宿主 ABI 缺少唯一 cinterop 绑定证据`);

      const byRule = new Map();
      for (const entry of entries.filter(entry => verifiedAbis.includes(entry.abi))) {
        const identity = JSON.stringify([entry.rule.ruleId, entry.rule.changedInSdk, entry.family, entry.header]);
        if (!byRule.has(identity)) byRule.set(identity, new Map());
        byRule.get(identity).set(entry.abi, entry);
      }
      for (const records of byRule.values()) {
        const abis = [...records.keys()].sort();
        const origin = abis.map(abi => ({
          abi, definition: relativeSource(modulePaths.get(item.rootAlias), records.get(abi).definition),
          declarations: relativeSource(modulePaths.get(item.rootAlias), records.get(abi).declarations),
        }));
        matches.push({ ...records.get(abis[0]), ...base, abis, origin, detectionSource: 'KOTLIN_CINTEROP_STATIC' });
      }
    }
    const byOccurrence = new Map();
    const refs = cpfSourceReferences(parsed, item, roots.get(item.rootAlias), cpf, declarationsByPackage.get(parsed.packageName));
    for (const ref of refs) {
      const codeLocation = location(sourcePath, text, ref.start);
      if (ref.gap) {
        if (!posixLocations.has(codeLocation + ':' + ref.name))
          gaps.add(`${codeLocation} [${ref.abi}] ${ref.name}：${ref.gap}`);
        continue;
      }
      const key = occurrence(codeLocation, ref.entry.rule, ref.entry.api);
      if (seen.has(key)) continue;
      if (!byOccurrence.has(key)) byOccurrence.set(key, { ...ref.entry, codeLocation, name: ref.name,
        binding: ref.binding, usage: ref.kind, abis: [], origins: [], detectionSource: 'KOTLIN_CPF_STATIC' });
      const hit = byOccurrence.get(key);
      if (hit.abis.includes(ref.abi)) continue;
      hit.abis.push(ref.abi);
      hit.origins.push({ abi: ref.abi, version: ref.version, archiveSha256: ref.archiveSha256, library: ref.entry.module, header: ref.entry.header,
        nativeSymbol: ref.entry.nativeSymbol, sdkDeclarationHeader: ref.entry.sdkDeclarationHeader,
        ...(ref.entry.bridge ? { bridge: ref.entry.bridge } : {}) });
    }
    for (const hit of byOccurrence.values()) {
      const versions = new Set(hit.origins.map(origin => origin.version));
      hit.cpfEvidence = versions.size === 1
        ? { version: hit.origins[0].version, archiveSha256: hit.origins[0].archiveSha256 } : {};
      matches.push(hit);
    }
    for (const bridge of arkTsBridgeCalls(parsed.body, parsed.imports)) {
      bridgeCandidates.push({ codeLocation: location(sourcePath, text, bridge.start), member: bridge.member, abis: item.abis,
        status: 'RECEIVER_REQUIRES_CONFIRMATION' });
    }
  }
  const current = await discoverKmpSources(project.root, modules, signal, options);
  if (scope.moduleRoot !== current?.moduleRoot || JSON.stringify(scope.roots) !== JSON.stringify(current?.roots) ||
      JSON.stringify(scope.files) !== JSON.stringify(current?.files) || JSON.stringify(scope.gaps) !== JSON.stringify(current?.gaps) ||
      JSON.stringify(scope.bindings) !== JSON.stringify(current?.bindings) ||
      JSON.stringify(scope.artifacts) !== JSON.stringify(current?.artifacts) ||
      JSON.stringify([...scope.inputs]) !== JSON.stringify([...current.inputs]))
    return failure('Kotlin 扫描范围或 Gradle 配置在发布前变化，已丢弃本次 Kotlin 结果');
  for (const [file, expected] of [...sourceHashes, ...headerInputs]) {
    if (sha256(await readFile(file, { signal })) !== expected)
      return failure('Kotlin 扫描源码或头文件在发布前变化，已丢弃本次 Kotlin 结果');
  }
  let cpfError = cpf?.error;
  for (const [file, expected] of cpfInputs) {
    try {
      if (sha256(await readFile(file, { signal })) === expected) continue;
    } catch {
      signal.throwIfAborted();
    }
    cpfError = 'CPF 绑定索引或发行版登记在扫描期间变化或不可读，已丢弃 CPF 命中';
    break;
  }
  if (cpfError) gaps.add(cpfError);
  const cpfCoverage = scope.roots.flatMap(root => root.targets.map(target => {
    const abi = KMP_TARGET_ABIS.get(target);
    const version = root.cpfVersions?.[abi];
    const status = !cpf ? 'NO_SELECTED_RULES' : cpfError ? 'INDEX_MISSING' : !version ? 'VERSION_UNRESOLVED'
      : cpf.releases.get(version)?.abis.includes(abi) ? 'INDEX_MATCHED' : 'INDEX_MISSING';
    const label = status === 'INDEX_MISSING' ? '缺少 CPF 绑定索引' : '未核实 Kotlin/Native 工具链版本';
    if (!cpfError && ['INDEX_MISSING', 'VERSION_UNRESOLVED'].includes(status))
      gaps.add(`${root.id} · ${abi}${version ? ' · ' + version : ''}：${label}`);
    return { module: root.id, abi, ...(version ? { version } : {}), status };
  }));
  if (!files.length) gaps.add('已核实 Kotlin 发布关系，未发现当前范围可扫描的 Kotlin 文件');
  return {
    matches: cpfError ? matches.filter(match => match.detectionSource !== 'KOTLIN_CPF_STATIC') : matches,
    summary: {
      status: !files.length ? 'NOT_SCANNED' : gaps.size ? 'PARTIAL' : 'SCANNED', scannedFileCount: files.length, targets: scope.targets,
      ...(scope.artifacts?.length ? { artifacts: scope.artifacts } : {}),
      ...(scope.nativeEvidence?.length ? { nativeContext: { hostProduct: options.hostProduct, records: scope.nativeEvidence } } : {}),
      ...(js.length ? { kotlinJs: js } : {}),
      limitations: [LIMITATION],
      ...(roots.size === 1 ? { root: [...roots.values()][0] } : { roots: [...roots.values()] }),
      files,
      ...(scope.model ? { model: scope.model } : {}),
      cpf: { coverage: cpfCoverage, releases: cpfError ? [] : cpf?.used ?? [],
        ...(!cpfError && cpf?.used.length === 1 ? cpf.used[0] : {}),
        ...(!cpfError && cpf ? { indexSha256: cpf.indexSha256 } : {}) },
      ...(bridgeCandidates.length ? { bridgeCandidates } : {}),
      gaps: [...gaps],
    },
  };
}
