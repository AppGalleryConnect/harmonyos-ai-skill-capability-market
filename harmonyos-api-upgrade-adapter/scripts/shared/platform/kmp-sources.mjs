import path from 'node:path';
import { stat } from 'node:fs/promises';
import { listFiles } from '../io/fs-utils.mjs';
import { inputText, localPath, sharedLibrary, readKmpHost, TARGET_ABIS } from './kmp-host.mjs';
import { kotlinTokens, tokenBlock } from './kotlin-source.mjs';
import { normalizeComparablePath, samePath } from './paths.mjs';
import { inside, relativeSource, SOURCE_EXCLUDED } from './source-scope.mjs';
import { KMP_ROOT_ALIAS, publicationSources, readKmpModel } from './kmp-model.mjs';

export { KMP_ROOT_ALIAS };
export { isKotlinScanFinding } from './source-types.mjs';

const identifier = /^[A-Za-z_]\w*$/;
const projectId = /^:[A-Za-z0-9_-]+(?::[A-Za-z0-9_-]+)*$/;

function at(tokens, offset, parts) {
  return parts.every((part, i) => tokens[offset + i] === part);
}

function literal(value) {
  return /^"[^"\\$]*"$/.test(value ?? '') ? value.slice(1, -1) : null;
}

function argsAt(tokens, offset) {
  return tokenBlock(tokens, offset, '(', ')');
}

function* topLevel(tokens) {
  const closing = { '(': ')', '[': ']', '{': '}' };
  for (let i = 0; i < tokens.length; i++) {
    yield i;
    if (Object.hasOwn(closing, tokens[i]))
      i = tokenBlock(tokens, i, tokens[i], closing[tokens[i]])?.end ?? tokens.length;
  }
}

function* calls(tokens, name) {
  for (const i of topLevel(tokens)) {
    if (tokens[i] !== name || tokens[i - 1] === '.') continue;
    const args = argsAt(tokens, i + 1);
    if (args) yield { args: args.body, block: tokenBlock(tokens, args.end + 1)?.body };
  }
}


function namedBlock(tokens, name) {
  for (const i of topLevel(tokens)) {
    if (tokens[i] === name && tokens[i - 1] !== '.' && tokens[i + 1] === '{') return tokenBlock(tokens, i + 1)?.body;
  }
  return null;
}

function sourceSetBlocks(tokens) {
  const blocks = new Map();
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] !== '{') continue;
    const block = tokenBlock(tokens, i);
    if (!block) break;
    const declared = ['creating', 'getting'].includes(tokens[i - 1]) && tokens[i - 2] === 'by';
    const explicit = at(tokens, i - 11, ['val']) && at(tokens, i - 9, ['=', 'sourceSets', '.', 'create', '(']) &&
      at(tokens, i - 2, ['.', 'apply']) && tokens[i - 3] === ')' && literal(tokens[i - 4]) === tokens[i - 10];
    const name = explicit ? tokens[i - 10] : declared ? tokens[i - 3] : tokens[i - 1];
    const external = name === 'dependencies' && tokens[i - 2] === '.';
    const sourceSet = external ? tokens[i - 3] : name;
    const filter = tokens[i + 6];
    if (at(tokens, i - 1, ['matching', '{', 'it', '.', 'name', '=', '=']) &&
        at(tokens, i + 7, ['}', '.', 'configureEach', '{']) && identifier.test(literal(filter) ?? '')) {
      const configured = tokenBlock(tokens, i + 10);
      const set = literal(filter);
      if (configured) {
        blocks.set(set, [...(blocks.get(set) ?? []), ...configured.body]);
        i = configured.end;
        continue;
      }
    }
    if (identifier.test(sourceSet ?? '') && (external || declared || tokens[i - 2] !== '.')) {
      const body = external ? tokens.slice(i - 1, block.end + 1) : block.body;
      blocks.set(sourceSet, [...(blocks.get(sourceSet) ?? []), ...body]);
    }
    i = block.end;
  }
  return blocks;
}

function localDependencies(body, context, gaps) {
  const requirements = new Set();
  for (const i of topLevel(body)) {
    if (!['api', 'implementation'].includes(body[i]) || body[i - 1] === '.') continue;
    const dependency = argsAt(body, i + 1)?.body;
    if (!dependency?.some((token, offset) =>
      token === 'projects' || token === 'project' && dependency[offset + 1] === '(')) continue;
    const named = at(dependency, 2, ['path', '=']);
    const index = named ? 4 : 2;
    const project = literal(dependency[index]);
    if (at(dependency, 0, ['project', '(']) && dependency.length === index + 2 &&
        dependency[index + 1] === ')' && projectId.test(project ?? '')) requirements.add(project);
    else gaps.add('无法静态解析 ' + context + ' 的本地 Gradle 依赖');
  }
  return requirements;
}

// Split only the outer varargs. A computed argument cannot supply evidence for
// a path, even when it contains string literals or nested calls with commas.
function sourceDirectoryArgs(tokens, multiple) {
  const paths = [];
  let start = 0;
  for (const i of topLevel(tokens)) {
    if (tokens[i] !== ',') continue;
    paths.push(i === start + 1 ? literal(tokens[start]) : null);
    start = i + 1;
  }
  if (start < tokens.length) paths.push(tokens.length === start + 1 ? literal(tokens[start]) : null);
  return multiple || paths.length === 1 ? paths : [null];
}

function sourceDirectoryKind(moduleRoot, directory) {
  const parts = path.relative(moduleRoot, directory).split(path.sep);
  if (!inside(moduleRoot, directory) || !parts[0] || (parts.length === 1 && parts[0].toLowerCase() === 'src')) return null;
  // A specific generated source root is the only static exception to the
  // build exclusion. Never descend from build/ or build/generated/ itself.
  const generated = parts[0] === 'build' && parts[1] === 'generated' && parts.length > 2;
  if (parts.slice(generated ? 1 : 0).some(part => SOURCE_EXCLUDED.has(part) || part.toLowerCase() === 'build')) return null;
  return generated || parts.some(part => part.toLowerCase() === 'generatedkotlin') ? 'generated' : 'source';
}

function targetInputs(build, module, target, gaps) {
  const sourceSets = namedBlock(build, 'sourceSets') ?? [];
  const blocks = sourceSetBlocks(sourceSets);
  const defaultOhos = sourceSets.some((_, i) => at(sourceSets, i,
    ['matching', '{', 'it', '.', 'name', '=', '=', '"ohosMain"', '}', '.', 'configureEach'])) &&
    !build.some(token => ['dependsOn', 'applyHierarchyTemplate', 'applyDefaultHierarchyTemplate'].includes(token)) &&
    !module.properties.has('kotlin.mpp.applyDefaultHierarchyTemplate');
  const directories = new Set(), dependencies = new Set(), visited = new Set();
  const { moduleRoot, id } = module;
  function visit(set) {
    if (visited.has(set)) return;
    visited.add(set);
    const body = blocks.get(set) ?? [];
    const context = id + ' ' + set;
    const direct = new Set();
    let guarded = false;
    for (const i of topLevel(body)) {
      if (!guarded && body[i - 1] !== '.') direct.add(i);
      // topLevel skips braced branches. Also exclude the receiver immediately
      // following an unbraced condition, such as if (flag) kotlin.srcDir(...).
      guarded = body[i] === 'else' || body[i] === 'do' ||
        (body[i] === '(' && ['if', 'for', 'while'].includes(body[i - 1]));
      if (!at(body, i, ['dependencies', '{'])) continue;
      for (const dependency of localDependencies(tokenBlock(body, i + 1).body, context, gaps))
        dependencies.add(dependency);
    }
    const defaults = path.join(moduleRoot, 'src', set, 'kotlin');
    const additions = [];
    let includeDefault = true;
    for (let i = 0; i < body.length; i++) {
      if (body[i] === 'dependsOn') {
        const parent = body[i + 2];
        if (body[i + 1] === '(' && identifier.test(parent ?? '') &&
          (body[i + 3] === ')' || at(body, i + 3, ['.', 'get', '(', ')', ')']))) visit(parent);
        else gaps.add(`无法静态解析 ${context} 的 dependsOn`);
      }
      if (!at(body, i, ['kotlin', '.'])) continue;
      const member = body[i + 2];
      const args = (member === 'srcDir' || member === 'srcDirs') && argsAt(body, i + 3);
      if (args && body[args.end + 1] !== '.') {
        const paths = direct.has(i) ? sourceDirectoryArgs(args.body, member === 'srcDirs') : [null];
        for (const value of paths) {
          if (!value || path.isAbsolute(value) || value.includes(':'))
            gaps.add(`无法静态核实 ${context} 的附加 Kotlin 源目录（含生成源码），可提供 Gradle 编译模型`);
          else additions.push(path.resolve(moduleRoot, value));
        }
        i = args.end;
        continue;
      }
      // The shared demo moves its default arm64 directory into ohosMain and excludes it here.
      if (member === 'exclude' && at(body, i + 3, ['{', 'it', '.', 'file', '.', 'toPath', '(', ')', '.', 'startsWith', '(']) &&
        at(body, i + 15, [')', '}'])) {
        const variable = body[i + 14];
        const index = body.findIndex((_, offset) => at(body, offset, ['val', variable, '=', 'file', '(']));
        const excluded = index < 0 ? null : literal(body[index + 5]);
        if (excluded && path.resolve(moduleRoot, excluded) === defaults) {
          includeDefault = false;
          continue;
        }
      }
      includeDefault = false;
      additions.length = 0;
      gaps.add(`无法静态解析 ${context} 的 Kotlin 源目录设置`);
      break;
    }
    for (const directory of includeDefault ? [defaults, ...additions] : additions) {
      if (sourceDirectoryKind(moduleRoot, directory)) directories.add(directory);
      else gaps.add(`${context} 的 Kotlin 源目录未纳入静态范围：${relativeSource(moduleRoot, directory) || '.'}，可提供 Gradle 编译模型`);
    }
  }
  visit(`${target}Main`);
  if (defaultOhos) visit('ohosMain');
  visit('commonMain');
  return { directories, dependencies };
}

// Recognize finite Gradle loops with literal variants or target/ABI pairs.
function literalLoop(tokens, offset, names) {
  const kind = tokens[offset];
  if (!names.includes(kind) || tokens[offset - 1] === '.') return null;
  const args = argsAt(tokens, offset + 1);
  if (!args || !at(tokens, args.end + 1, ['.', 'forEach', '{'])) return null;
  const body = tokenBlock(tokens, args.end + 3)?.body;
  if (!body) return null;
  const tuple = at(body, 0, ['(']) && at(body, 2, [',']) && at(body, 4, [')', '-', '>']);
  const variables = tuple ? [body[1], body[3]] : [body[0]];
  if (!variables.every(name => identifier.test(name ?? '')) || new Set(variables).size !== variables.length ||
      !tuple && !at(body, 1, ['-', '>']) || kind === 'mapOf' && !tuple) return null;
  const bindings = [];
  for (let i = 0; i < args.body.length;) {
    const values = tuple ? [literal(args.body[i]), literal(args.body[i + 2])] : [literal(args.body[i])];
    if (values.some(value => !/^[A-Za-z0-9_-]+$/.test(value ?? '')) || tuple && args.body[i + 1] !== 'to') return null;
    i += tuple ? 3 : 1;
    if (i < args.body.length && args.body[i++] !== ',') return null;
    bindings.push(new Map(variables.map((name, index) => [name, values[index]])));
  }
  return { body: body.slice(tuple ? 7 : 3), bindings };
}

function boundString(token, bindings) {
  if (!/^"[^"\\]*"$/.test(token ?? '')) return null;
  const value = token.slice(1, -1).replace(/\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))/g,
    (_, braced, plain) => bindings.get(braced ?? plain) ?? '$');
  return value.includes('$') ? null : value;
}

function availableTargets(kotlin) {
  const result = new Set();
  for (const i of topLevel(kotlin)) {
    if (TARGET_ABIS.has(kotlin[i]) && ['(', '{'].includes(kotlin[i + 1])) result.add(kotlin[i]);
    if (kotlin[i] !== 'listOf') continue;
    const args = argsAt(kotlin, i + 1)?.body ?? [];
    for (const j of topLevel(args)) {
      if (TARGET_ABIS.has(args[j]) && at(args, j + 1, ['(', ')'])) result.add(args[j]);
    }
  }
  return result;
}

async function hostDestination(args, tokens, gradleRoot, properties) {
  let destination;
  if (args.length === 6 && at(args, 0, ['rootProject', '.', 'file', '(']) && args[5] === ')') {
    destination = literal(args[4]);
  } else if (args.length === 10 && at(args, 0, ['rootProject', '.', 'layout', '.', 'projectDirectory', '.', 'dir', '(']) && args[9] === ')') {
    destination = literal(args[8]);
  } else if (args.length === 1 && identifier.test(args[0])) {
    const declarations = [...topLevel(tokens)].filter(i => ['val', 'var'].includes(tokens[i]) && tokens[i + 1] === args[0]);
    if (declarations.length !== 1) return null;
    let start = declarations[0];
    if (tokens[start] !== 'val') return null;
    if (at(tokens, start + 2, [':', 'String'])) start += 2;
    if (!at(tokens, start + 2, ['=', '(', 'project', '.', 'findProperty', '(']) ||
        !at(tokens, start + 9, [')', 'as', 'String', '?', ')', '?', ':', 'rootProject', '.', 'projectDir', '.', 'resolve', '(']) ||
        !at(tokens, start + 23, [')', '.', 'absolutePath']) ||
        ['.', '+', '?'].includes(tokens[start + 26])) return null;
    const property = literal(tokens[start + 8]);
    if (!property) return null;
    const override = properties.get(property);
    if (override === null) return null;
    destination = override ?? literal(tokens[start + 22]);
  }
  return destination ? localPath(gradleRoot, path.resolve(gradleRoot, destination), 'directory') : null;
}

function projectProperties(text) {
  const result = new Map();
  for (const line of (text ?? '').split(/\r?\n/)) {
    const entry = line.match(/^\s*([\w.-]+)(?:\s*[=:]\s*|\s+|$)(.*?)\s*$/);
    if (!entry) continue;
    const [, name, value] = entry;
    result.set(name, !value || value.includes('\\') || result.has(name) ? null : value);
  }
  return result;
}

function catalogKotlinVersions(text = '') {
  const sections = new Map();
  let section;
  for (const line of text.split(/\r?\n/)) {
    const heading = line.match(/^\s*\[([\w.-]+)\]\s*(?:#.*)?$/);
    if (heading) {
      section = heading[1];
      if (!sections.has(section)) sections.set(section, new Map());
      continue;
    }
    const record = line.match(/^\s*([\w.-]+)\s*=\s*(.*?)\s*(?:#.*)?$/);
    if (!record || !sections.has(section)) continue;
    const values = sections.get(section);
    values.set(record[1], values.has(record[1]) ? null : record[2]);
  }
  const aliases = new Map();
  for (const [alias, entry] of sections.get('plugins') ?? []) {
    if (!entry || !/\bid\s*=\s*"org\.jetbrains\.kotlin\.multiplatform"/.test(entry)) continue;
    const direct = entry.match(/\bversion\s*=\s*"([^"]+)"/)?.[1];
    const ref = entry.match(/\bversion\.ref\s*=\s*"([\w.-]+)"/)?.[1];
    const name = alias.replace(/[-_]/g, '.');
    const version = direct ?? literal(sections.get('versions')?.get(ref));
    aliases.set(name, aliases.has(name) ? null : version);
  }
  return aliases;
}

function kotlinVersion(tokens, catalog, properties) {
  if (properties.has('kotlin.native.home')) return null;
  const plugins = namedBlock(tokens, 'plugins') ?? [];
  const versions = new Set();
  for (const name of ['id', 'kotlin']) {
    for (const i of topLevel(plugins)) {
      if (plugins[i] !== name || plugins[i + 1] !== '(') continue;
      const expected = name === 'id' ? '"org.jetbrains.kotlin.multiplatform"' : '"multiplatform"';
      if (plugins[i + 2] === expected && at(plugins, i + 3, [')', 'version']))
        versions.add(literal(plugins[i + 5]));
    }
  }
  for (const { args } of calls(plugins, 'alias')) {
    if (!at(args, 0, ['libs', '.', 'plugins', '.'])) continue;
    const alias = args.slice(4).join('');
    if (catalog.has(alias)) versions.add(catalog.get(alias));
  }
  const version = versions.size === 1 ? [...versions][0] : null;
  if (properties.has('kotlin.native.version') && properties.get('kotlin.native.version') !== version) return null;
  return /^2\.2\.21-\d+\.\d+\.\d+$/.test(version ?? '') ? version : null;
}

function changesCopyFiles(body) {
  return [...topLevel(body)].some(i => ['exclude', 'rename', 'eachFile', 'setIncludes', 'setExcludes'].includes(body[i]));
}

function sharedLibraryNames(tokens) {
  const names = new Set();
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] !== 'sharedLib' || tokens[i - 1] !== '.') continue;
    const block = tokenBlock(tokens, i + 1) ?? tokenBlock(tokens, (argsAt(tokens, i + 1)?.end ?? tokens.length) + 1);
    for (const j of topLevel(block?.body ?? [])) {
      if (at(block.body, j, ['baseName', '='])) {
        const name = 'lib' + (literal(block.body[j + 2]) ?? '') + '.so';
        if (sharedLibrary.test(name)) names.add(name);
      }
    }
  }
  return names;
}

function copyArtifacts(tokens, destination, destinations, names, bindings, result) {
  for (const { args, block } of calls(tokens, 'from')) {
    if (block && changesCopyFiles(block)) continue;
    const directory = args.length === 8 && at(args, 0, ['layout', '.', 'buildDirectory', '.', 'dir', '(']) && args[7] === ')';
    const binary = args.length === 8 && at(args, 0, ['layout', '.', 'buildDirectory', '.', 'file', '(']) && args[7] === ')';
    const projectFile = args.length === 6 && at(args, 0, ['project', '.', 'file', '(']) && args[5] === ')';
    const source = boundString(directory || binary ? args[6] : projectFile ? args[4] : args.length === 1 ? args[0] : null, bindings);
    if (!source) continue;
    const includes = [...calls(block ?? [], 'include')];
    const into = [...calls(block ?? [], 'into')];
    if (into.length > 1 || into.some(entry => entry.args.length !== 1)) continue;
    const targetDir = into.length ? boundString(into[0].args[0], bindings) : '';
    // A child CopySpec resolves a leading slash from the task's destination.
    // Keep the outer destination bound to the verified host and reject traversal.
    if (targetDir === null || /[:\\]/.test(targetDir) || targetDir.startsWith('//') ||
        targetDir.split('/').includes('..')) continue;
    const sourcePattern = directory ? /^bin\/(ohosArm64|ohosX64)\/[A-Za-z0-9_-]+\/?$/ :
      binary ? /^bin\/(ohosArm64|ohosX64)\/[A-Za-z0-9_-]+\/([^/]+)$/ :
        /^build\/bin\/(ohosArm64|ohosX64)\/[A-Za-z0-9_-]+\/([^/]+)$/;
    const match = source.match(sourcePattern);
    const abi = TARGET_ABIS.get(match?.[1]);
    const binaries = directory ? includes.filter(entry => entry.args.length === 1).map(entry => literal(entry.args[0])) : [match?.[2]];
    for (const name of binaries) {
      if (!names.has(name) || !abi || !directory && includes.length &&
          !includes.some(entry => entry.args.length === 1 && literal(entry.args[0]) === name)) continue;
      const consumerPath = path.posix.join(destination, targetDir.replace(/^\//, ''), name);
      if (destinations.get(abi)?.has(consumerPath)) result.set(consumerPath, { path: consumerPath, abi, target: match[1] });
    }
  }
}

async function publishedArtifacts(module, hostRoot, gradleRoot, destinations) {
  const result = new Map(), { tokens, kotlin, properties } = module;
  const names = sharedLibraryNames(kotlin);
  if (!names.size) return [];
  const inspectTasks = async (body, bindings) => {
    for (const i of topLevel(body)) {
      if (!at(body, i, ['tasks', '.', 'register', '<', 'Copy', '>', '(']) || body[i + 8] !== ')') continue;
      const task = tokenBlock(body, i + 9)?.body;
      if (!task || changesCopyFiles(task)) continue;
      const into = [...calls(task, 'into')];
      if (into.length !== 1) continue;
      const name = into[0].args.length === 1 ? into[0].args[0] : null;
      if (name && (bindings.has(name) || [body, task].some(block => block.some((token, j) =>
        ['val', 'var'].includes(token) && block[j + 1] === name && block !== tokens)))) continue;
      const host = await hostDestination(into[0].args, tokens, gradleRoot, properties);
      if (!host || !inside(hostRoot, host)) continue;
      const destination = relativeSource(hostRoot, host);
      copyArtifacts(task, destination, destinations, names, bindings, result);
      for (const offset of topLevel(task)) {
        const loop = literalLoop(task, offset, ['mapOf']);
        for (const row of loop?.bindings ?? []) copyArtifacts(loop.body, destination, destinations, names, new Map([...bindings, ...row]), result);
      }
    }
  };
  await inspectTasks(tokens, new Map());
  for (const i of topLevel(tokens)) {
    const loop = literalLoop(tokens, i, ['listOf', 'arrayOf']);
    for (const row of loop?.bindings ?? []) await inspectTasks(loop.body, row);
  }
  return [...result.values()].filter(artifact => module.targets.has(artifact.target));
}


async function gradleModules(gradleRoot, hostRoot, settings, inputs, signal, properties) {
  const tokens = kotlinTokens(settings).map(token => token.value);
  const versionOverride = tokens.some(token => ['useVersion', 'useModule', 'defaultLibrariesExtensionName'].includes(token));
  const catalog = catalogKotlinVersions(await inputText(gradleRoot, path.join(gradleRoot, 'gradle', 'libs.versions.toml'), inputs) ?? '');
  const ids = new Set(), remapped = new Set(), modules = new Map();
  for (const { args } of calls(tokens, 'include')) {
    if (!args.every((token, i) => i % 2 ? token === ',' : projectId.test(literal(token) ?? ''))) continue;
    for (let i = 0; i < args.length; i += 2) ids.add(literal(args[i]));
  }
  for (const i of topLevel(tokens)) {
    if (tokens[i] !== 'project') continue;
    const args = argsAt(tokens, i + 1);
    if (args && at(tokens, args.end + 1, ['.', 'projectDir', '='])) remapped.add(literal(args.body[0]));
  }
  const roots = new Set();
  for (const id of [...ids].sort()) {
    signal?.throwIfAborted();
    if (remapped.has(id) || remapped.has(null)) continue;
    const expected = path.join(gradleRoot, ...id.slice(1).split(':'));
    const moduleRoot = await localPath(gradleRoot, expected, 'directory');
    if (!moduleRoot || inside(hostRoot, moduleRoot) || samePath(moduleRoot, gradleRoot) ||
        !samePath(moduleRoot, expected) || roots.has(normalizeComparablePath(moduleRoot))) continue;
    const build = await inputText(moduleRoot, path.join(moduleRoot, 'build.gradle.kts'), inputs);
    if (!build) continue;
    const tokens = kotlinTokens(build).map(token => token.value);
    const kotlin = namedBlock(tokens, 'kotlin');
    if (!kotlin) continue;
    roots.add(normalizeComparablePath(moduleRoot));
    modules.set(id, { id, moduleRoot, tokens, kotlin, properties, targets: availableTargets(kotlin),
      cpfVersion: versionOverride ? null : kotlinVersion(tokens, catalog, properties) });
  }
  return modules;
}

async function discoverFiles(publications, modules, gaps, signal, includeGenerated) {
  const proven = new Map();
  function dependenciesOf(id, target) {
    signal?.throwIfAborted();
    const module = modules.get(id);
    if (!proven.has(id)) proven.set(id, { module, targets: new Map(), directories: new Map() });
    const scope = proven.get(id);
    if (scope.targets.has(target)) return scope.targets.get(target);
    const { directories, dependencies } = targetInputs(module.kotlin, module, target, gaps);
    for (const directory of directories) {
      if (!scope.directories.has(directory)) scope.directories.set(directory, new Set());
      scope.directories.get(directory).add(TARGET_ABIS.get(target));
    }
    const confirmed = [];
    for (const id of dependencies) {
      if (modules.get(id)?.targets.has(target)) confirmed.push(id);
      else gaps.add(`${module.id} 的本地依赖 ${id} 缺少可核实的 ${target} 编译范围`);
    }
    scope.targets.set(target, confirmed);
    return confirmed;
  }
  const artifacts = publications.map(({ module, target, path, abi }) => ({
    module: module.id, path, abi, sourceModules: publicationSources(module.id, id => dependenciesOf(id, target)),
  }));
  const roots = [], files = new Map();
  const producers = new Set(publications.map(({ module }) => module.id));
  const order = [...producers, ...[...proven.keys()].filter(id => !producers.has(id)).sort()];
  for (const id of order) {
    const { module, targets, directories } = proven.get(id);
    const { moduleRoot } = module;
    const root = { id, moduleRoot, alias: roots.length ? 'kmp-root-' + (roots.length + 1) : KMP_ROOT_ALIAS,
      targets: [...targets.keys()].sort(),
      ...(module.cpfVersion ? { cpfVersions: Object.fromEntries([...targets.keys()].map(target => [TARGET_ABIS.get(target), module.cpfVersion])) } : {}) };
    roots.push(root);
    for (const [directory, abis] of directories) {
      signal?.throwIfAborted();
      const generated = sourceDirectoryKind(moduleRoot, directory) === 'generated';
      if (generated && !includeGenerated) continue;
      const physical = await localPath(moduleRoot, directory, 'directory');
      if (generated && (!physical || !samePath(physical, directory))) {
        gaps.add(`Kotlin 源目录缺失或已重定向（生成源码）：${id} ${relativeSource(moduleRoot, directory)}，可提供 Gradle 编译模型`);
        continue;
      }
      if (!physical) {
        try {
          await stat(directory);
          gaps.add(`Kotlin 源目录超出 Gradle 模块范围：${id} ${relativeSource(moduleRoot, directory)}`);
        } catch (error) {
          if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
        }
        continue;
      }
      if (!samePath(physical, directory) && sourceDirectoryKind(moduleRoot, physical) !== 'source') {
        gaps.add(`Kotlin 源目录指向未核实的路径：${id} ${relativeSource(moduleRoot, directory)}`);
        continue;
      }
      const contents = await listFiles(physical, file => file.endsWith('.kt'),
        candidate => !SOURCE_EXCLUDED.has(path.basename(candidate)));
      for (const file of contents) {
        const key = normalizeComparablePath(file);
        if (!files.has(key)) files.set(key, { file, rootAlias: root.alias, abis: new Set() });
        for (const abi of abis) files.get(key).abis.add(abi);
      }
    }
  }
  return {
    roots, artifacts,
    files: [...files.values()].sort((a, b) => a.file.localeCompare(b.file))
      .map(item => ({ ...item, abis: [...item.abis].sort() })),
  };
}

export async function discoverKmpSources(hostRoot, modules, signal, options = {}, host = null) {
  const { modelFile, expectedModelSha256, hostProduct, nativeBuilds = [], includeGenerated = true } = options;
  const { inputs, consumers, nativeEvidence, legacyLibrary } = host ?? await readKmpHost(hostRoot, modules, signal, options);
  if (!modelFile && !legacyLibrary && !consumers.length) return null;
  const unavailable = message => ({ gaps: [message], files: [], inputs, moduleRoot: null });
  const gradleRoot = path.dirname(hostRoot);
  if (modelFile) {
    try {
      const scope = await readKmpModel({ file: modelFile, expectedSha256: expectedModelSha256,
        gradleRoot, hostRoot, hostProduct, consumers, signal });
      return { ...scope, inputs: new Map([...inputs, ...scope.inputs]), nativeEvidence };
    } catch (error) {
      signal?.throwIfAborted();
      if (expectedModelSha256) return unavailable('KMP 模型或消费证据已失效');
      const scope = await discoverKmpSources(hostRoot, modules, signal, { hostProduct, nativeBuilds, includeGenerated });
      return { ...(scope ?? unavailable('Kotlin 补扫未执行')), gaps: ['KMP 模型未采信：' + (error.code ?? error.message),
        ...(scope?.gaps ?? [])] };
    }
  }
  const settings = await inputText(gradleRoot, path.join(gradleRoot, 'settings.gradle.kts'), inputs);
  if (!settings) return legacyLibrary ? unavailable('宿主引用 Kotlin 原生库，但未找到同级 Gradle 工程配置') : null;
  const properties = projectProperties(await inputText(gradleRoot, path.join(gradleRoot, 'gradle.properties'), inputs));
  const projects = await gradleModules(gradleRoot, hostRoot, settings, inputs, signal, properties);
  const kotlinProjects = [...projects.values()].filter(module => module.targets.size);
  if (!kotlinProjects.length && !legacyLibrary) return null;

  const destinations = new Map();
  for (const consumer of consumers) for (const [abi, paths] of consumer.destinations) {
    if (!destinations.has(abi)) destinations.set(abi, new Set());
    for (const file of paths) destinations.get(abi).add(file);
  }
  const byPath = new Map();
  for (const module of kotlinProjects) {
    signal?.throwIfAborted();
    for (const artifact of await publishedArtifacts(module, hostRoot, gradleRoot, destinations)) {
      if (!byPath.has(artifact.path)) byPath.set(artifact.path, []);
      byPath.get(artifact.path).push({ module, ...artifact });
    }
  }
  const gaps = new Set();
  const publications = [];
  const names = new Set(kotlinProjects.flatMap(module => [...sharedLibraryNames(module.kotlin)]));
  for (const [abi, paths] of destinations) for (const file of paths) {
    const matches = byPath.get(file) ?? [];
    if (matches.length === 1) publications.push(matches[0]);
    else if (matches.length > 1 || names.has(path.posix.basename(file)) || path.posix.basename(file) === 'libkn.so')
      gaps.add(`${abi} 的宿主共享库 ${file} 缺少唯一可核实的 Gradle 发布关系`);
  }
  // A neighbouring OHOS project may publish a library with the same basename
  // to a different app. Require an actual destination match for custom names.
  if (!publications.length && !legacyLibrary && !byPath.size) return null;
  if (options.restricted) return unavailable('当前扫描范围受限，未枚举 Kotlin 源码');
  if (!publications.length)
    return { files: [], inputs, moduleRoot: null, gaps: gaps.size ? [...gaps] :
      ['已发现鸿蒙 Kotlin 构建或宿主库线索，尚未核实 Gradle 发布产物与宿主的链接关系，可提供 Gradle 编译模型'] };

  const targets = [...new Set(publications.map(artifact => artifact.target))].sort();
  for (const consumer of consumers) if (Array.isArray(consumer.abiFilters)) for (const abi of consumer.abiFilters) {
    if ([...consumer.destinations.values()].some(paths => publications.some(item => paths.has(item.path))) &&
        !publications.some(item => item.abi === abi && consumer.destinations.get(abi)?.has(item.path)))
      gaps.add(`宿主模块 ${consumer.name} 的 ${abi} 缺少已核实的 Kotlin/Native 发布产物`);
  }
  const scope = await discoverFiles(publications, projects, gaps, signal, includeGenerated);
  return { moduleRoot: publications[0].module.moduleRoot, inputs, targets, gaps: [...gaps], ...scope, nativeEvidence };
}
