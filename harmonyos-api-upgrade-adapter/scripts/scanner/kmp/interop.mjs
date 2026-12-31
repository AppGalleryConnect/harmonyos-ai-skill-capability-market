import path from 'node:path';
import { readFile, realpath } from 'node:fs/promises';
import { sha256 } from '../../shared/io/fs-utils.mjs';
import { kotlinTokens, tokenBlock } from '../../shared/platform/kotlin-source.mjs';
import { inside } from '../../shared/platform/source-scope.mjs';

const qualifiedName = /^(?:[A-Za-z_]\w*\.)*[A-Za-z_]\w*$/;
const headerName = /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.h$/;

export function sdkHeaders(toolchain, inputs) {
  const headers = new Map();
  return async (family, header) => {
    const key = family + '/' + header;
    if (headers.has(key)) return headers.get(key);
    let result = null;
    const sdk = toolchain.sdkFamilies?.[family];
    if (typeof sdk === 'string' && headerName.test(header)) {
      try {
        const include = await realpath(path.join(path.dirname(sdk), 'native', 'sysroot', 'usr', 'include'));
        const file = await realpath(path.join(include, ...header.split('/')));
        if (inside(include, file)) {
          const bytes = await readFile(file);
          const hash = sha256(bytes);
          inputs.set(file, hash);
          result = { text: bytes.toString('utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, ''), sha256: hash };
        }
      } catch (error) {
        if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
      }
    }
    headers.set(key, result);
    return result;
  };
}

function cParameters(header, name) {
  return header?.text.match(new RegExp(
    '^\\s*[^#\\n;{}]+\\b' + name + '\\s*\\(([^;{}]*)\\)\\s*(?:__[^;]+)?;', 'm'))?.[1];
}

export function declaresCFunction(header, name) {
  return cParameters(header, name) !== undefined;
}

function parameterCount(tokens) {
  if (!tokens.length || tokens.length === 1 && tokens[0] === 'void') return 0;
  let depth = 0, count = 1;
  for (const token of tokens) {
    if (['(', '<', '['].includes(token)) depth++;
    if ([')', '>', ']'].includes(token)) depth--;
    if (!depth && token === ',') count++;
  }
  return tokens.at(-1) === ',' ? count - 1 : count;
}

function definitionFields(text) {
  const options = new Map();
  for (const line of text.split(/^---\s*$/m, 1)[0].split(/\r?\n/)) {
    const field = line.match(/^\s*([\w.]+)\s*=\s*([^#]*?)\s*(?:#.*)?$/);
    if (!field) {
      if (line.trim() && !line.trim().startsWith('#')) return null;
      continue;
    }
    if (options.has(field[1]) || field[1].startsWith('headers.') || field[1].startsWith('headerFilter.')) return null;
    options.set(field[1], field[2]);
  }
  const packageName = options.get('package');
  const headers = (options.get('headers') ?? '').split(/\s+/);
  const filters = options.get('headerFilter')?.split(/\s+/) ?? headers;
  if (!qualifiedName.test(packageName ?? '') || packageName.startsWith('platform.') || !headers.every(name => headerName.test(name)))
    return null;
  return { packageName, headers: headers.filter(header => filters.includes(header)) };
}

function declaredExternalNames(text, packageName) {
  const lines = text.split(/\r?\n/);
  const packageLine = lines.find(line => /^\s*package\s/.test(line));
  if (packageLine?.trim().replace(/;$/, '') !== 'package ' + packageName) return new Map();
  const tokens = kotlinTokens(text).map(token => token.value);
  const declarations = new Map();
  let nesting = 0;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === '{') nesting++;
    if (tokens[i] === '}') nesting--;
    if (nesting || tokens[i] !== 'fun' || tokens[i + 2] !== '(' || !/^[A-Za-z_]\w*$/.test(tokens[i + 1])) continue;
    const argumentsBlock = tokenBlock(tokens, i + 2, '(', ')');
    if (!argumentsBlock) continue;
    const name = tokens[i + 1];
    const supported = !declarations.has(name) && tokens[i - 1] === 'external' &&
      tokens[argumentsBlock.end + 1] === ':' && !argumentsBlock.body.includes('=') && !argumentsBlock.body.includes('vararg');
    declarations.set(name, supported ? parameterCount(argumentsBlock.body) : null);
    i = argumentsBlock.end;
  }
  return new Map([...declarations].filter(([, count]) => count !== null));
}

function ruleHeader(apiPath, header) {
  const rulePath = apiPath?.replaceAll('\\', '/');
  if (!/^\/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_-]+\.h$/.test(rulePath ?? '')) return null;
  const posix = rulePath.match(/\/ndk_musl_include\/(.+)$/)?.[1];
  if (posix) return posix === header ? 'openharmony' : null;
  const parts = header.split('/');
  const normalized = rulePath.replace('/include/', '/');
  if (parts.length < 2 || !normalized.endsWith('/' + parts.slice(-2).join('/'))) return null;
  return rulePath.includes('/hmscore_sdk_c/') ? 'hms' : 'openharmony';
}

export async function cinteropBindings(scope, rules, readHeader, gaps, signal) {
  const bindings = new Map(), byName = new Map();
  for (const rule of rules) {
    for (const api of rule.affectedApis ?? []) {
      const name = api.interfaceName;
      if (String(api.implementLanguage).toLowerCase() !== 'c' || api.interfaceType !== 'method' ||
          !/^[A-Za-z_]\w*$/.test(name ?? '')) continue;
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push({ rule, api });
    }
  }
  const verifiedFiles = new Map();
  for (const { rootAlias, abi, definition, declarations, sdkHeaders: observed } of scope.bindings ?? []) {
    const key = JSON.stringify([definition, declarations, observed]);
    if (!verifiedFiles.has(key)) {
      const [definitionText, declarationText] = await Promise.all([
        readFile(definition, { encoding: 'utf8', signal }), readFile(declarations, { encoding: 'utf8', signal }),
      ]);
      const fields = definitionFields(definitionText);
      const names = fields && declaredExternalNames(declarationText, fields.packageName);
      const matches = [];
      if (!names?.size) gaps.add(`${rootAlias} 有无法核实的 cinterop 包名或生成声明`);
      for (const [name, arity] of names ?? []) {
        for (const { rule, api } of byName.get(name) ?? []) {
          const candidates = [];
          for (const header of fields.headers) {
            const family = ruleHeader(api.completePath, header);
            if (!family) continue;
            const current = await readHeader(family, header);
            const expected = observed.filter(entry => entry.family === family && entry.path === header);
            const parameters = cParameters(current, name);
            if (expected.length !== 1 || expected[0].sha256 !== current?.sha256 ||
                parameters === undefined || parameters.includes('...')) continue;
            if (parameterCount(kotlinTokens(parameters).map(token => token.value)) === arity)
              candidates.push({ family, header });
          }
          if (candidates.length === 1)
            matches.push({ name: fields.packageName + '.' + name, rule, api, ...candidates[0] });
          else gaps.add(`${rootAlias} 的 ${fields.packageName}.${name} 缺少唯一的 SDK 头文件声明证据`);
        }
      }
      verifiedFiles.set(key, matches);
    }
    if (!bindings.has(rootAlias)) bindings.set(rootAlias, new Map());
    const module = bindings.get(rootAlias);
    for (const match of verifiedFiles.get(key)) {
      if (!module.has(match.name)) module.set(match.name, []);
      module.get(match.name).push({ ...match, abi, definition, declarations });
    }
  }
  return bindings;
}

// A literal JsObject member identifies a call site. Registration can still select its ArkTS implementation at runtime.
export function arkTsBridgeCalls(tokens, imports) {
  const jsTypes = [...imports].filter(([, names]) => names.size === 1 &&
    names.has('androidx.compose.ui.napi.JsObject')).map(([name]) => name);
  if (!jsTypes.length) return [];
  const values = tokens.map(token => token.value);
  const typedFunctions = new Set();
  for (let i = 0; i < values.length; i++) {
    if (values[i] !== 'fun' || values[i + 1] === undefined) continue;
    const args = tokenBlock(values, i + 2, '(', ')');
    if (args && !args.body.length && values[args.end + 1] === ':' && jsTypes.includes(values[args.end + 2]))
      typedFunctions.add(values[i + 1]);
  }
  const scopes = [new Map()], calls = [];
  for (let i = 0; i < values.length; i++) {
    if (values[i] === '{') scopes.push(new Map());
    if (values[i] === '}' && scopes.length > 1) scopes.pop();
    if (['val', 'var'].includes(values[i])) {
      const name = values[i + 1];
      const typed = values[i + 2] === ':' && jsTypes.includes(values[i + 3]);
      const inferred = values[i + 2] === '=' && typedFunctions.has(values[i + 3]) &&
        values[i + 4] === '(' && values[i + 5] === ')';
      scopes.at(-1).set(name, typed || inferred);
    }
    if (values[i - 2] === '.' || values[i] !== '.' || values[i + 1] !== 'call' || values[i + 2] !== '(') continue;
    const receiver = values[i - 1], name = values[i + 3]?.match(/^"([A-Za-z_]\w*)"$/)?.[1];
    const declaration = scopes.findLast(scope => scope.has(receiver));
    if (declaration?.get(receiver) && name && [')', ','].includes(values[i + 4]))
      calls.push({ start: tokens[i + 1].start, member: name });
  }
  return calls;
}
