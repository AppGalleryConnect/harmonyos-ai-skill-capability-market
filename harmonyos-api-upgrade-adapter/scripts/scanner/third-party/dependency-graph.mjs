import path from 'node:path';
import { sha256 } from '../../shared/io/fs-utils.mjs';
import { portablePath } from '../../shared/platform/paths.mjs';
import { isThirdPartyAnalysisVersion as exact } from '../../shared/platform/third-party-analysis.mjs';
import { packageReader } from './package-identity.mjs';
import { checkWithOhpm } from './coverage.mjs';
import { THIRD_PARTY_ALL_SCOPE, THIRD_PARTY_SCHEMA_VERSION, inventoryCounts } from '../../shared/format/third-party-results.mjs';

const sections = ['dependencies', 'dynamicDependencies', 'devDependencies'];
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const relative = (root, file) => portablePath(path.relative(root, file)) || '.';
const label = node => node.name + '@' + (node.version || '版本待确认');
const sorted = items => [...items].sort();

// Keep local type paths even when a module lock cannot supply a registry version.
function nativeTypePath(name, ...values) {
  if (!name.endsWith('.so')) return;
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const file = portablePath(value).replace(/^file:/, '');
    if (/(?:^|\/)src\/main\/cpp\/types\/[^/]+\/?$/.test(file)) return 'file:' + file;
  }
}

function dependencies(source, gaps, owner) {
  const result = [];
  for (const section of sections) {
    if (source?.[section] != null && !record(source[section])) {
      gaps.push(owner + ' 的 ' + section + ' 结构无法识别');
      continue;
    }
    for (const [name, info] of Object.entries(source?.[section] ?? {})) {
      const value = typeof info === 'string' ? info : info?.version;
      const version = typeof value === 'string' ? portablePath(value) : '';
      result.push({ name, version, section, specifier: typeof info?.specifier === 'string' ? info.specifier : version, fallback: info?.fallback });
    }
  }
  return result;
}

// Only supplement missing edges. A declaration is never allowed to replace an installed resolution.
function moduleRoots({ root, project, lock, declarations, gaps }) {
  const roots = new Map();
  const registered = project.modules ?? project.sourceScope?.modules ?? [];
  const paths = new Set(['.', ...registered.map(item => relative(root, item.root))]);
  for (const item of project.buildProfile?.modules ?? []) {
    if (!registered.some(module => module.name === item.name)) gaps.push('无法读取注册模块 ' + item.name);
  }
  for (const [name, value] of Object.entries(lock.modules ?? {})) {
    const module = relative(root, path.resolve(root, portablePath(name)));
    if (project.buildProfile && !paths.has(module)) {
      gaps.push('主锁包含未登记模块 ' + module + '，未作为扫描入口');
      continue;
    }
    if (!record(value)) gaps.push(module + ' 模块记录无法识别');
    roots.set(module, dependencies(value, gaps, module));
  }
  for (const [module, value] of Object.entries(declarations)) {
    const entries = roots.get(module) ?? [];
    const declared = dependencies(value, gaps, module);
    for (const edge of entries) {
      if (!declared.some(item => item.name === edge.name && item.section === edge.section))
        gaps.push(module + ' 的 ' + edge.name + ' 仅见于安装锁，需核对模块声明');
    }
    for (const edge of declared) {
      const resolve = spec => spec.startsWith('file:')
        ? 'file:' + relative(root, path.resolve(value.directory, portablePath(spec.slice(5)))) : spec;
      edge.version = resolve(edge.version);
      const match = entries.find(item => item.name === edge.name && item.section === edge.section);
      if (!match) {
        if (lock.modules) gaps.push(module + ' 主锁缺少 ' + edge.name + '，已补充模块声明');
        if (!edge.version && !value.hasModuleLock)
          gaps.push((module === '.' ? '工程根目录' : module) + '的 oh-package-lock.json5 缺失或未提供解析记录，三方库版本待确认');
        entries.push({ ...edge, module });
      } else if (edge.specifier !== match.specifier) {
        // Keep the original request for diagnostics. Coverage follows the installed resolution.
        match.declaredSpecifier = edge.specifier;
      }
    }
    roots.set(module, entries);
  }
  return roots;
}

function aggregate(nodes, edges, gaps) {
  const groups = new Map(), byVersion = new Map();
  for (const node of nodes.values()) {
    if (node.hidden) continue;
    const identity = label(node);
    const instance = node.contentHash || node.physicalId || node.installationKey;
    const key = JSON.stringify([identity, instance, node.manifestHash, node.moduleHash, node.integrity, node.readStatus, node.targetApiLevel]);
    if (!groups.has(key)) {
      const group = { first: node, variants: [], sources: new Set(), parents: new Set(), names: new Set(),
        kinds: new Set(), routes: new Map(), direct: false, indirect: false };
      groups.set(key, group);
      if (!byVersion.has(identity)) byVersion.set(identity, []);
      byVersion.get(identity).push(group);
    }
    const group = groups.get(key);
    group.variants.push(node);
    group.names.add(node.alias);
    for (const [module, route] of node.routes) {
      group.sources.add(module);
      if (!group.routes.has(module) || group.routes.get(module).depth > route.depth) group.routes.set(module, route);
    }
    node.group = group;
  }
  for (const edge of edges) {
    const group = nodes.get(edge.to)?.group;
    if (!group) continue;
    group.kinds.add(edge.section[0].toUpperCase() + edge.section.slice(1));
    if (edge.module != null) group.direct = true;
    else {
      group.indirect = true;
      group.parents.add(label(nodes.get(edge.from)));
    }
  }
  const libs = [];
  for (const group of groups.values()) {
    const { first, variants, routes } = group;
    const { name, version, type, versionResolved, versionSource, nameSource, specifier, installationStatus,
      manifestHash, installation, composeBridgeEvidence, form, readStatus, apiVersions, targetApiLevel } = first;
    const collision = byVersion.get(label(first)).length > 1;
    const problems = [...new Set(variants.flatMap(item => item.problems))];
    if (collision) problems.push('同名版本对应多个不同或无法核实的安装内容');
    for (const problem of problems) gaps.push(label(first) + ' ' + problem);
    const id = first.name + '@' + first.version + (collision ? '#' + sha256(first.key).slice(0, 16) : '');
    for (const node of variants) node.libId = id;
    // Only materialize a few paths. All edges remain available in the scan JSON.
    const dependencyPaths = [], entryDependencies = new Set();
    const addPath = (module, route) => {
      if (dependencyPaths.length >= 5) return;
      const chain = [];
      for (let cursor = route; cursor; cursor = cursor.parent) chain.push(cursor.label);
      dependencyPaths.push([module, ...chain.reverse()]);
    };
    for (const [module, route] of routes) addPath(module, route);
    for (const node of variants) for (const [module, route] of node.alternatives) {
      if (route !== node.routes.get(module)) {
        let ancestor = route.parent;
        while (ancestor && ancestor.key !== node.key) ancestor = ancestor.parent;
        if (ancestor) continue; // keep cycle edges in the graph, not in suggested upgrade paths
      }
      entryDependencies.add(route.entry);
      if (route !== routes.get(module)) addPath(module, route);
    }
    libs.push({ id, name, version, type, versionResolved, versionSource, nameSource, specifier, installationStatus,
      manifestHash, installation, composeBridgeEvidence, form, readStatus, apiVersions, targetApiLevel,
      integrity: first.integrity, archiveHash: first.archiveHash, moduleHash: first.moduleHash,
      archiveDeclaration: first.archiveDeclaration, directory: first.directory,
      identityConflict: collision || variants.some(node => node.identityConflict), gaps: problems,
      installedName: first.alias, lockVersion: first.lockVersion, declaredNames: sorted(group.names),
      modules: sorted(group.sources), depTypes: sorted(group.kinds), parents: sorted(group.parents),
      minDepth: Math.min(...[...routes.values()].map(route => route.depth)), dependencyPaths,
      entryDependencies: sorted(entryDependencies), dependencyType: group.direct ? group.indirect ? 'BOTH' : 'DIRECT' : 'TRANSITIVE' });
  }
  return libs.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version) || a.modules[0].localeCompare(b.modules[0]) || a.id.localeCompare(b.id));
}

export async function collectGraph(context) {
  const { root, lock, gaps, files, lockHash, ohpm, classify, exclude, bridge, declaration, overrideCount } = context;
  const packages = record(lock.packages) ? lock.packages : {};
  const roots = moduleRoots(context), identify = packageReader(context);
  const nodes = new Map(), edges = [], expected = new Set();
  let excludedCount = 0, systemLibraryCount = 0, localModuleCount = 0;
  if (lock.lockVersion && !['1.0', '1'].includes(String(lock.lockVersion))) gaps.push('主锁格式版本未经验证 ' + lock.lockVersion);
  if (lock.modules && !record(lock.packages)) gaps.push('主锁缺少有效的 packages 安装记录');
  async function resolve(edge, owner) {
    const { name } = edge;
    const nativeTypes = nativeTypePath(name, edge.version, edge.specifier);
    let version = nativeTypes || edge.version;
    if (version && !version.startsWith('file:') && (Object.hasOwn(packages, name + '@file:' + version)
      || /\.(har|tgz)$/i.test(version) || roots.has(version) || version.startsWith('oh_modules/'))) version = 'file:' + version;
    const lookup = name + '@' + version;
    const pkg = version && Object.hasOwn(packages, lookup) ? packages[lookup] : null;
    const moduleLock = edge.module != null ? context.declarations[edge.module]?.moduleLock : null;
    const fallback = edge.fallback && moduleLock?.packages?.[edge.fallback.key];
    // A shared package can have different downstream resolutions in each module lock.
    const installationKey = version ? lookup : lookup + '?' + sha256(owner).slice(0, 16);
    const key = !pkg && fallback ? JSON.stringify([installationKey, edge.module, edge.fallback.key]) : installationKey;
    if (nodes.has(key)) return nodes.get(key);
    const type = classify(version);
    const internal = type === 'localModule' && !nativeTypes && await context.isInternal(version.slice(5));
    const info = internal || nativeTypes ? { name, version, problems: [] } : await identify({ ...edge, type, version, record: pkg });
    let hidden = nativeTypes ? 'nativeTypes' : internal ? 'local' : exclude(info.name);
    if (!hidden && info.installedRoot && !info.problems.length
      && await context.declarationsOnly(info.installedRoot, info.manifest)) {
      hidden = 'declarations';
    }
    const node = { ...info, key, installationKey, type, alias: name, lockVersion: version, specifier: edge.specifier,
      routes: new Map(), alternatives: [], hidden, children: [] };
    nodes.set(key, node);
    if (internal) localModuleCount++;
    if (hidden === 'system') systemLibraryCount++;
    if (hidden === 'framework') excludedCount++;
    if (nativeTypes) return node;
    if (!internal && !record(pkg)) {
      if (hidden) gaps.push(lookup + ' 缺少安装锁记录，无法确认完整下游依赖');
      else node.problems.push('缺少安装锁记录，无法确认完整下游依赖');
    }
    node.children = dependencies(pkg, gaps, key);
    if (!pkg && fallback) {
      for (const child of dependencies(fallback, gaps, key)) {
        const request = child.name + '@' + child.version;
        const mapped = moduleLock.specifiers[request];
        const childKey = typeof mapped === 'string' ? mapped : request;
        const resolved = moduleLock.packages[childKey];
        const trusted = resolved?.name === child.name && exact(resolved.version) && resolved.registryType !== 'local';
        const lockedPath = childKey.startsWith(child.name + '@') ? childKey.slice(child.name.length + 1) : null;
        const types = nativeTypePath(child.name, child.version, resolved?.resolved, lockedPath);
        node.children.push({ ...child, module: edge.module, version: types || (trusted ? resolved.version : ''),
          fallback: trusted ? { name: child.name, version: resolved.version, key: childKey } : undefined });
      }
    }
    if (internal) {
      const module = relative(root, path.resolve(root, version.slice(5)));
      if (roots.has(module)) node.children = roots.get(module);
      else if (!pkg) gaps.push('本地模块未登记 ' + module);
    }
    for (const dep of dependencies(info.manifest, gaps, key)) {
      if (dep.section === 'devDependencies' || node.children.some(child => child.name === dep.name)) continue;
      if (!nativeTypePath(dep.name, dep.specifier)) gaps.push(lookup + ' 下游依赖未解析 ' + dep.name);
      node.children.push({ ...dep, version: '', specifier: dep.version });
    }
    if (!hidden) {
      node.composeBridgeEvidence = bridge({ name, type, version });
      node.form = type === 'localHar' ? 'LOCAL_HAR' : type === 'remote' ? 'BINARY' : 'LOCAL_MODULE';
      if (declaration) Object.assign(node, await declaration(node));
    }
    return node;
  }
  for (const [module, initial] of roots) {
    const queue = initial.map(edge => ({ edge, parent: null }));
    for (let i = 0; i < queue.length; i++) {
      const { edge, parent } = queue[i];
      const node = await resolve(edge, parent?.key ?? module);
      const prior = parent?.routes.get(module);
      if (!parent || parent.routes.size === 1) edges.push({ ...(parent ? { from: parent.key } : { module }),
        to: node.key, section: edge.section, declaredName: edge.name, specifier: edge.specifier,
        ...(edge.declaredSpecifier !== undefined ? { declaredSpecifier: edge.declaredSpecifier } : {}) });
      expected.add(module + ' → ' + node.alias + '@' + node.lockVersion);
      const route = { key: node.key, label: label(node), parent: prior, entry: prior?.entry ?? label(node), depth: (prior?.depth ?? 0) + 1 };
      if (parent) node.alternatives.push([module, route]);
      if (node.routes.has(module)) continue;
      node.routes.set(module, route);
      // Development dependencies belong only to their declaring module's initial queue.
      for (const child of node.children) {
        if (child.section !== 'devDependencies') queue.push({ edge: child, parent: node });
      }
    }
  }
  const libs = aggregate(nodes, edges, gaps);
  const crossCheckStatus = gaps.length || overrideCount || context.forceCheck
    ? await checkWithOhpm(root, ohpm, expected, gaps) : 'NOT_RUN';
  const registeredCount = context.project.buildProfile?.modules?.length ?? context.project.modules?.length;
  const locked = new Set(Object.keys(lock.modules ?? {}).map(key => relative(root, path.resolve(root, portablePath(key)))));
  const lockedModuleCount = (context.project.modules ?? []).filter(item => locked.has(relative(root, item.root))).length;
  const status = !lock.modules ? roots.size ? 'FALLBACK' : 'UNAVAILABLE' : gaps.length ? 'PARTIAL' : 'COMPLETE';
  const graph = { nodes: [...nodes.values()].map(({ key, name, version, libId, hidden }) => ({ key, name, version, libId, hidden })), edges };
  const inputs = files.map(({ file, hash }) => [relative(root, file), hash]).sort();
  const fingerprint = inputs.length ? sha256(JSON.stringify([inputs, graph])) : null;
  return { files, summary: { schemaVersion: THIRD_PARTY_SCHEMA_VERSION, scope: THIRD_PARTY_ALL_SCOPE, status, crossCheckStatus, fingerprint,
    lockHash, registeredCount, lockedModuleCount, graph, libs, libCount: libs.length, ...inventoryCounts(libs), localModuleCount, systemLibraryCount,
    excludedCount, overrideCount, gaps: [...new Set(gaps)] } };
}
