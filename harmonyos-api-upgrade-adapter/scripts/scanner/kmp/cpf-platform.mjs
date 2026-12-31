import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { sha256 } from '../../shared/io/fs-utils.mjs';
import { isKmpCApi } from './entry.mjs';
import { declaresCFunction } from './interop.mjs';

const indexFile = fileURLToPath(new URL('./cpf-platform-index.json', import.meta.url));
const releasesFile = fileURLToPath(new URL('./cpf-platform-releases.json', import.meta.url));
const identifier = /^[A-Za-z_]\w*$/;
const normalizedSignature = value => String(value ?? '').trim().replace(/\s+/g, ' ');
const ruleKey = (symbol, kind, header, signature) => JSON.stringify([symbol, kind, header, normalizedSignature(signature)]);
const platformName = name => name?.startsWith('platform.');
const parameterDeclaration = new Set(['val', 'var', 'fun', 'class', 'object', 'interface', 'typealias']);

function containsDeclaration(header, binding) {
  if (binding.kind === 'FUNCTION') return declaresCFunction(header, binding.symbol);
  if (binding.kind === 'FUNCTION_POINTER')
    return new RegExp('^\\s*#\\s*define\\s+' + binding.symbol + '\\s+' + binding.nativeSymbol + '\\b', 'm').test(header?.text ?? '');
  return new RegExp('\\b' + binding.symbol + '\\b').test(header?.text ?? '');
}

async function declarationHeader(binding, readHeader) {
  // SDK releases can move a declaration to a quoted include of the published umbrella header.
  let paths = [binding.header];
  const visited = new Set();
  while (paths.length && visited.size + paths.length <= 128) {
    const matches = [], following = new Set();
    for (const file of paths) {
      visited.add(file);
      const header = await readHeader(binding.family, file);
      if (containsDeclaration(header, binding)) matches.push(file);
      for (const [, relative] of (header?.text ?? '').matchAll(/^\s*#\s*include\s*"([^"\r\n]+\.h)"/gm)) {
        if (path.posix.isAbsolute(relative) || relative.includes('\\')) continue;
        const candidate = path.posix.join(path.posix.dirname(file), relative);
        if (!candidate.startsWith('../') && !visited.has(candidate)) following.add(candidate);
      }
    }
    if (matches.length) return matches.length === 1 ? matches[0] : null;
    paths = [...following].filter(file => !visited.has(file));
  }
  return null;
}

export async function cpfPlatformRules(rules, readHeader, inputs, roots) {
  const candidates = new Set();
  const selected = new Map();
  for (const rule of rules) {
    for (const api of rule.affectedApis ?? []) {
      if (!isKmpCApi(api)) continue;
      candidates.add(api.interfaceName);
      const key = ruleKey(api.interfaceName, api.interfaceType, api.completePath, api.methodDefinition);
      if (!selected.has(key)) selected.set(key, []);
      selected.get(key).push({ rule, api });
    }
  }
  if (!candidates.size) return null;
  try {
    return await loadBindings(candidates, selected, readHeader, inputs, roots);
  } catch (error) {
    // Keep the rule names so unresolved calls can still be located without a trusted index.
    return { candidates, releases: new Map(), bindings: new Map(), used: [],
      error: 'CPF 绑定索引不可用，相关调用需核查：' + (error.code ?? error.message) };
  }
}

async function loadBindings(candidates, selected, readHeader, inputs, roots) {
  const [bytes, releaseBytes] = await Promise.all([readFile(indexFile), readFile(releasesFile)]);
  // A checkout can convert line endings. Pin the LF digest for every release, including the base version.
  const indexSha256 = sha256(Buffer.from(bytes.toString('latin1').replaceAll('\r\n', '\n'), 'latin1'));
  const registry = JSON.parse(releaseBytes);
  if (registry.indexSha256 !== indexSha256) throw new Error('索引 SHA-256 与发行版登记不一致');
  const index = JSON.parse(bytes);
  const releases = new Map(Object.entries(registry.releases));
  releases.set(index.version, { archiveSha256: index.archiveSha256, abis: Object.keys(index.exportsByTarget) });
  const used = new Map();
  for (const root of roots) for (const [abi, version] of Object.entries(root.cpfVersions ?? {})) {
    const release = releases.get(version);
    if (!release?.abis.includes(abi)) continue;
    if (!used.has(version)) used.set(version, { version, archiveSha256: release.archiveSha256, abis: new Set() });
    used.get(version).abis.add(abi);
  }
  const usedAbis = new Set([...used.values()].flatMap(release => [...release.abis]));
  const bindings = new Map();
  for (const raw of index.bindings) {
    if (!usedAbis.has(raw.abi)) continue;
    const matching = selected.get(ruleKey(raw.symbol, raw.ruleType, raw.rulePath, raw.ruleSignature));
    if (!matching?.length) continue;
    const sdkDeclarationHeader = await declarationHeader(raw, readHeader);
    if (!sdkDeclarationHeader) continue;
    if (!bindings.has(raw.name)) bindings.set(raw.name, []);
    bindings.get(raw.name).push(...matching.map(entry => ({ ...entry, ...raw, sdkDeclarationHeader })));
  }
  inputs.set(indexFile, sha256(bytes));
  inputs.set(releasesFile, sha256(releaseBytes));
  return { indexSha256, releases, exportsByTarget: index.exportsByTarget, candidates, bindings,
    used: [...used.values()].map(release => ({ ...release, abis: [...release.abis].sort() })) };
}

function qualified(values, i) {
  let start = i;
  while (values[start - 1] === '.' && identifier.test(values[start - 2] ?? '')) start -= 2;
  return { start, name: values.slice(start, i + 1).join('') };
}

function cinteropHelper(values, at, imports, names, expected) {
  const call = qualified(values, at);
  if (!expected.has(values[at])) return false;
  if (call.start !== at) return call.name === 'kotlinx.cinterop.' + values[at] && !names.has('kotlinx');
  if (names.has(call.name) || ['.', ':'].includes(values[at - 1])) return false;
  const explicit = imports.get(call.name);
  if (explicit) return explicit.size === 1 && explicit.has('kotlinx.cinterop.' + call.name);
  const star = imports.get('*');
  return star?.size === 1 && star.has('kotlinx.cinterop.*');
}

const structHelpers = new Set(['alloc', 'allocArray', 'cValue', 'sizeOf', 'alignOf']);
const callbackHelpers = new Set(['staticCFunction']);
const allocHelper = new Set(['alloc']);

function usage(values, i, start, kind, imports, names) {
  const before = values[start - 1], after = values[i + 1];
  if (before === '@' || parameterDeclaration.has(before) || after === ':') return null;
  const callableReference = before === ':' && values[start - 2] === ':';
  if (kind === 'FUNCTION') {
    if (callableReference) return 'FUNCTION_REFERENCE';
    return after === '(' ? 'CALL' : null;
  }
  if (kind === 'FUNCTION_POINTER') {
    if (after === '(' || after === '.' && values[i + 2] === 'invoke' && values[i + 3] === '(' ||
        after === '?' && values[i + 2] === '.' && values[i + 3] === 'invoke' && values[i + 4] === '(') return 'POINTER_CALL';
    return null;
  }
  if (kind === 'STRUCT') {
    if (before === '<' && after === '>' && ['(', '{'].includes(values[i + 2]) &&
        cinteropHelper(values, start - 2, imports, names, structHelpers)) return 'STRUCT_USE';
    return null;
  }
  if (kind === 'CALLBACK') {
    if (before === ':' && ['val', 'var'].includes(values[start - 3]) && after === '=' &&
        cinteropHelper(values, i + 2, imports, names, callbackHelpers) && ['(', '{'].includes(values[i + 3]))
      return 'CALLBACK_CREATION';
    return null;
  }
  if (before !== ':' && before !== '<' && after !== '(' &&
      (after !== '=' || values[i + 2] === '=')) return 'VALUE_READ';
  return null;
}

function wildcardNames(stars, value, exports) {
  const names = [];
  let unknown = false;
  for (const specifier of stars) {
    const pkg = specifier.slice(0, -2);
    if (!Object.hasOwn(exports, pkg)) unknown = true;
    else if (exports[pkg].includes(value)) names.push(pkg + '.' + value);
  }
  return { names, unknown };
}

const controlBlocks = new Set(['if', 'for', 'while', 'when', 'catch', 'try', 'else', 'finally', 'do', 'init']);
const scopedHelpers = new Set(['memScoped']);

function lexicalScopes(values, imports, namesAt, plainClasses) {
  const scopes = [{ id: 0, risk: false }], at = [], parentheses = [], opening = new Map();
  for (let i = 0; i < values.length; i++) {
    const current = values[i];
    if (current === '(') parentheses.push(i);
    if (current === ')') opening.set(i, parentheses.pop());
    if (current === '{') {
      const previous = values[i - 1];
      const call = previous === ')' ? (opening.get(i - 1) ?? i) - 1 : i - 1;
      let boundary = i - 1;
      while (boundary >= 0 && !['{', '}', ';', '='].includes(values[boundary])) boundary--;
      const header = values.slice(boundary + 1, i);
      const declaration = header.lastIndexOf('fun');
      const argumentStart = declaration < 0 ? -1 : header.indexOf('(', declaration);
      const ownFunction = argumentStart >= 0 && !header.slice(declaration, argumentStart).includes('.');
      const safe = ownFunction || plainClasses.has(i) || controlBlocks.has(previous) || controlBlocks.has(values[call]) ||
        cinteropHelper(values, call, imports, namesAt(call), scopedHelpers);
      scopes.push({ id: i, risk: scopes.at(-1).risk || !safe });
    }
    at[i] = { path: scopes.map(scope => scope.id), risk: scopes.at(-1).risk };
    if (current === '}' && scopes.length > 1) scopes.pop();
  }
  return at;
}

function structVariable(values, start, imports, names) {
  if (values[start - 1] === ':' && values[start - 3] === 'val') return start - 2;
  if (values[start - 1] !== '<' || !cinteropHelper(values, start - 2, imports, names, allocHelper)) return null;
  const helper = qualified(values, start - 2).start;
  return values[helper - 1] === '=' && values[helper - 3] === 'val' ? helper - 2 : null;
}

function sameOrChildScope(parent, child) {
  return parent.length <= child.length && parent.every((scope, index) => scope === child[index]);
}

function registrationCalls(values, imports, namesAt, scopes, callback, declarations) {
  const result = [];
  const { index: start, variable, scope, entry } = callback;
  for (let i = start + 1; i < values.length; i++) {
    if (values[i + 1] !== '(' || scopes[i].risk || !sameOrChildScope(scope, scopes[i].path)) continue;
    const ref = qualified(values, i);
    const exact = ref.start < i;
    const imported = imports.get(ref.name);
    const names = namesAt(i, callback.result.abi);
    const name = exact && !names.has('platform') && !imports.has('platform') ? ref.name
      : !exact && values[i - 1] !== '.' && !names.has(ref.name) && imported?.size === 1 ? [...imported][0] : null;
    const slot = entry.registrations?.find(item => item.name === name);
    if (!slot) continue;
    let depth = 0, first = i + 2, position = 0, argument = null, named = false;
    for (let j = first; j < values.length; j++) {
      const token = values[j];
      if (!depth && token === '=') named = true;
      if (!depth && [',', ')'].includes(token)) {
        if (position === slot.position && j === first + 1 && values[first] === variable) argument = first;
        if (token === ')') {
          if (!named && argument !== null && declarations.resolve(variable, argument)?.i === callback.declaration) result.push(argument);
          break;
        }
        first = j + 1;
        position++;
      } else if (['(', '[', '{', '<'].includes(token)) depth++;
      else if ([')', ']', '}', '>'].includes(token)) depth--;
    }
  }
  return result;
}

export function cpfSourceReferences(parsed, item, root, index, packageNames) {
  if (!index) return [];
  const { imports, body } = parsed;
  const values = body.map(token => token.value);
  const declarations = parsed.names;
  const namesAt = (i, abi) => ({ has: name => Boolean(declarations.resolve(name, i)) ||
    !imports.has(name) && (abi ? [abi] : item.abis).some(target => packageNames?.get(target)?.has(name)) });
  const scopes = lexicalScopes(values, imports, namesAt, declarations.plainClasses);
  const stars = imports.get('*') ?? new Set();
  const fromImports = new Map();
  for (const [local, paths] of imports) {
    if (local === '*') continue;
    const known = [...paths].filter(name => platformName(name) && index.candidates.has(name.split('.').at(-1)));
    if (known.length) fromImports.set(local, { names: known, ambiguous: paths.size !== 1 });
  }

  const results = [], structures = [], callbacks = [];
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (!index.candidates.has(value) && !fromImports.has(value)) continue;
    const ref = qualified(values, i);
    const exact = ref.start < i;
    if (declarations.declared.has(i) || values[i + 1] === ':') continue;
    if (exact && (!platformName(ref.name) || imports.has('platform'))) continue;
    if (!exact && values[i - 1] === '.') continue;
    const explicit = !exact && fromImports.get(value);
    // A business import (including an alias) wins over every wildcard candidate.
    if (!exact && !explicit && (imports.has(value) || ![...stars].some(platformName))) continue;
    if (parameterDeclaration.has(values[ref.start - 1]) || values[ref.start - 1] === '@') continue;
    const shadow = declarations.resolve(values[ref.start], i);
    if (shadow && !shadow.global) continue;

    for (const abi of item.abis) {
      const named = namesAt(i, abi);
      const version = root.cpfVersions?.[abi];
      const release = index.releases.get(version);
      const exports = release?.abis.includes(abi) ? index.exportsByTarget[abi] : null;
      const wildcard = exports && !exact && !explicit ? wildcardNames(stars, value, exports) : null;
      const names = exact ? [ref.name] : explicit ? explicit.names : wildcard?.names ?? [];
      const possible = names.flatMap(name => index.bindings.get(name) ?? []).filter(entry => entry.abi === abi);
      const label = names.length === 1 ? names[0] : value;
      const binding = exact ? 'QUALIFIED' : explicit ? 'EXPLICIT_IMPORT' : 'WILDCARD_IMPORT';
      const result = { start: body[i].start, name: label, abi, version, archiveSha256: release?.archiveSha256, binding };
      const callLike = ['(', ':', '=', ')', ',', '>', '.', '?'].includes(values[i + 1]) ||
        [':', '=', '(', ',', '<', '>', 'return'].includes(values[ref.start - 1]);
      if (!exports) {
        if (callLike) results.push({ ...result, gap: '该 ABI 缺少与项目工具链版本匹配的 CPF 绑定索引' });
        continue;
      }
      if (named.has(values[ref.start]) || !exact && (explicit?.ambiguous || wildcard?.unknown || names.length > 1 || scopes[i].risk)) {
        if (callLike && (possible.length || wildcard?.unknown))
          results.push({ ...result, gap: 'Kotlin 调用的导入或隐式接收者无法唯一解析' });
        continue;
      }
      if (!possible.length) {
        if (callLike && names.length === 1)
          results.push({ ...result, gap: '发现本轮规则同名引用，但 CPF 声明、规则签名或 SDK 头文件证据不足' });
        continue;
      }
      for (const entry of possible) {
        const kind = usage(values, i, ref.start, entry.kind, imports, named);
        if (entry.kind === 'STRUCT') {
          const declaration = structVariable(values, ref.start, imports, named);
          if (declaration !== null) structures.push({ variable: values[declaration], declaration,
            scope: scopes[i].path, index: i, result, entry });
        }
        if (entry.kind === 'CALLBACK' && values[ref.start - 1] === ':' && values[ref.start - 3] === 'val') {
          const variable = values[ref.start - 2];
          if (entry.registrations?.length)
            callbacks.push({ variable, declaration: ref.start - 2, scope: scopes[i].path, index: i, result, entry });
        }
        if (kind) results.push({ ...result, kind, entry });
        else if (callLike && entry.kind !== 'FUNCTION' && entry.kind !== 'VALUE')
          results.push({ ...result, gap: '该引用缺少实际结构体使用、回调创建或函数指针调用的证据' });
      }
    }
  }
  for (const { variable, declaration, scope, index: start, result, entry } of structures) {
    for (let i = start + 1; i < values.length; i++) {
      if (values[i] !== variable || values[i + 1] !== '.' || values[i - 1] === '.' || scopes[i].risk ||
          !sameOrChildScope(scope, scopes[i].path) || declarations.resolve(variable, i)?.i !== declaration ||
          !entry.members?.includes(values[i + 2])) continue;
      results.push({ ...result, start: body[i + 2].start, kind: 'STRUCT_FIELD', entry });
    }
  }
  for (const callback of callbacks) {
    for (const argument of registrationCalls(values, imports, namesAt, scopes, callback, declarations)) {
      results.push({ ...callback.result, start: body[argument].start,
        kind: 'CALLBACK_REGISTRATION', entry: callback.entry });
    }
  }
  return results;
}
