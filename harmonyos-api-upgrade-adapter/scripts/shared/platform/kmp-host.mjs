import path from 'node:path';
import { readFile, realpath, stat } from 'node:fs/promises';
import { sha256 } from '../io/fs-utils.mjs';
import { parseJson5 } from '../format/json5.mjs';
import { inside, relativeSource } from './source-scope.mjs';

export const TARGET_ABIS = new Map([['ohosArm64', 'arm64-v8a'], ['ohosX64', 'x86_64']]);
export const sharedLibrary = /^lib[A-Za-z0-9_.+-]+\.so$/;

export async function localPath(root, file, kind) {
  if (!inside(root, file)) return null;
  try {
    const physical = await realpath(file);
    if (!inside(root, physical)) return null;
    const info = await stat(physical);
    return (kind === 'directory' ? info.isDirectory() : info.isFile()) ? physical : null;
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return null;
    throw error;
  }
}

export async function inputText(parent, file, inputs) {
  const physical = await localPath(parent, file, 'file');
  if (!physical) return null;
  const text = await readFile(physical, 'utf8');
  inputs.set(physical, sha256(text));
  return text;
}

function cmakeAbiAliases(cmake) {
  const aliases = new Set();
  const branches = /\bif\s*\(\s*CMAKE_OHOS_ARCH_ABI\s+STREQUAL\s+"x86_64"\s+OR\s+OHOS_ARCH\s+STREQUAL\s+"x86_64"\s*\)\s*set\s*\(\s*([A-Za-z_]\w*)\s+"x86_64"\s*\)\s*else\s*\(\s*\)\s*set\s*\(\s*\1\s+"arm64-v8a"\s*\)\s*endif\s*\(\s*\)/gi;
  for (const [, name] of cmake.matchAll(branches)) {
    const assignments = new RegExp('\\b(?:set|unset|option)\\s*\\(\\s*' + name + '(?:\\s|\\))', 'gi');
    if ([...cmake.matchAll(assignments)].length === 2) aliases.add(name);
  }
  return aliases;
}

function cmakeDestinations(hostRoot, consumer) {
  const { root, cmakePath, cmake, abiFilters } = consumer;
  const abis = [...TARGET_ABIS.values()].filter(abi => !Array.isArray(abiFilters) || abiFilters.includes(abi));
  const imported = [...cmake.matchAll(/\bIMPORTED_LOCATION(?:_[A-Z]+)?\s+(?:"([^"]+)"|([^\s)]+))/gi)]
    .map(match => match[1] ?? match[2]);
  const direct = [...cmake.matchAll(/\btarget_link_libraries\s*\(([^()]*)\)/gi)].flatMap(([, args]) =>
    [...args.matchAll(/"([^"]+)"|([^\s"]+)/g)].map(match => match[1] ?? match[2]));
  const libraries = [...imported, ...direct].filter(value => sharedLibrary.test(value.split('/').at(-1)));
  const legacyLibrary = libraries.some(value => path.posix.basename(value) === 'libkn.so');
  const locations = libraries.filter(value => value.includes('/'));
  const destinations = new Map();
  if (!locations.length) return { destinations, legacyLibrary };
  const aliases = cmakeAbiAliases(cmake);
  const directories = new Map([['CMAKE_CURRENT_SOURCE_DIR', path.dirname(cmakePath)]]);
  for (const [, name, quoted, plain] of cmake.matchAll(/\bset\s*\(\s*([A-Za-z_]\w*)\s+(?:"([^"]+)"|([^\s)]+))\s*\)/gi)) {
    const value = (quoted ?? plain).match(/^\$\{([A-Za-z_]\w*)\}(?:\/([^$]*))?$/);
    const writes = new RegExp('\\b(?:set|unset|option)\\s*\\(\\s*' + name + '(?:\\s|\\))', 'gi');
    if (value && directories.has(value[1]) && [...cmake.matchAll(writes)].length === 1)
      directories.set(name, path.resolve(directories.get(value[1]), value[2] ?? ''));
  }
  for (const abi of abis) {
    const paths = new Set();
    for (const location of locations) {
      const variable = location.match(/^\$\{([A-Za-z_]\w*)\}\//)?.[1];
      if (!directories.has(variable) && !location.startsWith('libs/')) continue;
      const relative = (variable ? location.slice(variable.length + 4) : location)
        .replace(/\$\{([A-Za-z_]\w*)\}/g, (expression, name) =>
          aliases.has(name) || ['OHOS_ARCH', 'CMAKE_OHOS_ARCH_ABI'].includes(name) ? abi : expression);
      if (/[:\\$]/.test(relative)) continue;
      const file = path.resolve(directories.get(variable) ?? root, relative);
      if (inside(root, file) && path.basename(path.dirname(file)) === abi)
        paths.add(relativeSource(hostRoot, file));
    }
    if (paths.size) destinations.set(abi, paths);
  }
  return { destinations, legacyLibrary };
}

async function configuredLibraries(hostRoot, module, hostProduct, nativeBuilds, inputs) {
  const result = [];
  for (const record of nativeBuilds.filter(item => item.module === module.name)) {
    if (typeof record.selectedNinja !== 'string' || !path.isAbsolute(record.selectedNinja) ||
        !/^[a-f0-9]{64}$/.test(record.ninjaSha256 ?? '')) continue;
    const cmakeRoot = path.join(module.root, '.cxx');
    const ninja = await localPath(cmakeRoot, path.resolve(record.selectedNinja), 'file');
    if (!ninja) continue;
    const [product, target, buildMode, abi, file, extra] = path.relative(cmakeRoot, ninja).split(path.sep);
    if (product !== hostProduct || module.target && module.target !== target || !['debug', 'release'].includes(buildMode) ||
        ![...TARGET_ABIS.values()].includes(abi) || file !== 'build.ninja' || extra) continue;
    const bytes = await readFile(ninja);
    if (sha256(bytes) !== record.ninjaSha256) continue;
    const paths = new Set();
    const graph = bytes.toString('utf8').replace(/\$\r?\n[ \t]*/g, '');
    for (const [, args] of graph.matchAll(/^build [^\n]*?:\s+\S*(?:SHARED|MODULE)_LIBRARY_LINKER__\S+\s+([^\n]+)/gm)) {
      for (const match of args.matchAll(/(?<!\S)(?:\$[ $:]|[^\s$])+(?=\s|$)/g)) {
        const token = match[0].replace(/\$([ $:])/g, '$1');
        if (!sharedLibrary.test(path.basename(token))) continue;
        const library = path.resolve(path.dirname(ninja), token);
        if (inside(module.root, library) && path.basename(path.dirname(library)) === abi)
          paths.add(relativeSource(hostRoot, library));
      }
    }
    if (!paths.size) continue;
    const localSources = (record.configurationSources ?? []).filter(entry =>
      typeof entry.file === 'string' && inside(hostRoot, entry.file));
    const configurationSources = [];
    for (const entry of localSources) {
      const physical = await localPath(hostRoot, entry.file, 'file');
      if (!physical || sha256(await readFile(physical)) !== entry.hash) break;
      configurationSources.push({ file: physical, hash: entry.hash });
    }
    if (!configurationSources.length || configurationSources.length !== localSources.length) continue;
    for (const { file, hash } of configurationSources) inputs.set(file, hash);
    inputs.set(ninja, record.ninjaSha256);
    result.push({ abi, paths, evidence: { module: module.name, selectedNinja: ninja,
      ninjaSha256: record.ninjaSha256, configurationSources } });
  }
  return result;
}

// Stay within the selected HarmonyOS modules. This step never opens a Gradle project.
export async function readKmpHost(hostRoot, modules, signal, { hostProduct, nativeBuilds = [] } = {}) {
  const inputs = new Map(), consumers = [], nativeEvidence = [];
  let legacyLibrary = false;
  for (const module of modules) {
    signal?.throwIfAborted();
    if (module.hasNativeConfig === false || !inside(hostRoot, module.root)) continue;
    const profile = await inputText(module.root, path.join(module.root, 'build-profile.json5'), inputs);
    const native = profile && parseJson5(profile)?.buildOption?.externalNativeOptions;
    if (typeof native?.path !== 'string') continue;
    const cmakePath = path.resolve(module.root, native.path);
    const cmake = (await inputText(module.root, cmakePath, inputs))?.replace(/#[^\n]*/g, '');
    if (!cmake) continue;
    const consumer = { name: module.name, root: module.root, cmakePath, cmake, abiFilters: native.abiFilters };
    const { destinations, legacyLibrary: linked } = cmakeDestinations(hostRoot, consumer);
    legacyLibrary ||= linked;
    for (const { abi, paths, evidence } of await configuredLibraries(hostRoot, module, hostProduct, nativeBuilds, inputs)) {
      legacyLibrary ||= [...paths].some(file => path.posix.basename(file) === 'libkn.so');
      if (!destinations.has(abi)) destinations.set(abi, new Set());
      const libraries = destinations.get(abi);
      const added = [...paths].filter(file => !libraries.has(file));
      if (added.length) {
        for (const file of added) libraries.add(file);
        nativeEvidence.push(evidence);
      }
    }
    if (destinations.size) consumers.push({ ...consumer, destinations });
  }
  return { inputs, consumers, nativeEvidence, legacyLibrary };
}
