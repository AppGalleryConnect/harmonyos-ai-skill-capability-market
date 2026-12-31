import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { sha256 } from '../shared/io/fs-utils.mjs';

const [auditPath, evidenceDirectory, stdlibDump, outputPath] = process.argv.slice(2);
if (!outputPath) throw new Error('Usage: node build-cpf-capi-index.mjs <coverage audit> <dump directory> <stdlib dump> <output JSON>');
const auditBytes = await readFile(auditPath);
const audit = JSON.parse(auditBytes);
const rows = audit.ruleAudit;
if (!Array.isArray(rows) || !/^2\.2\.21-\d+\.\d+\.\d+$/.test(audit.version) || !/^[a-f0-9]{64}$/.test(audit.archiveSha256))
  throw new Error('Invalid CPF release audit');

const seen = new Set();
const bindings = [];
const exportsByTarget = {};
const platformTargets = { ohos_arm64: 'arm64-v8a', ohos_x64: 'x86_64' };
const names = new Set(rows.map(row => row.symbol));
const standard = await readFile(stdlibDump, 'utf8');

function declaredNames(metadata, packageName) {
  const fragments = metadata.split(/^[ \t]*\/\/ package name: /m);
  return new Set(fragments.filter(fragment => fragment.split(/\r?\n/, 1)[0].trimEnd() === packageName).flatMap(fragment =>
    [...fragment.matchAll(/\b(?:fun|val|var|class|typealias|entry) (?:[\w/.]+\/)?([A-Za-z_]\w*)(?=\W)/g)].map(match => match[1])));
}

function callbackRegistrations(metadata, packageName, symbol) {
  const marker = packageName.replaceAll('.', '/') + '/' + symbol + '^';
  const declarations = metadata.matchAll(/^\s*public final external fun ([A-Za-z_]\w*)\((.*)\): [^\n]+$/gm);
  const result = [];
  for (const [, name, text] of declarations) {
    let depth = 0, parameter = 0;
    const roles = new Set();
    const parts = text.match(/\/\*.*?\*\/|[<>,()]|[^<>,()\/]+|\//g) ?? [];
    for (const part of parts) {
      if (part.startsWith('/*') && part.includes(marker)) roles.add(parameter);
      if (['<', '('].includes(part)) depth++;
      if (['>', ')'].includes(part)) depth--;
      if (!depth && part === ',') parameter++;
    }
    for (const position of roles) result.push({ name: packageName + '.' + name, position });
  }
  return result;
}

function requireEvidence(condition, description) {
  if (!condition) throw new Error('Incomplete CPF binding evidence: ' + description);
}

for (const [target, abi] of Object.entries(platformTargets)) {
  const actualLibraries = audit.platformInventory[target];
  const modules = new Map(actualLibraries.map(item => [item.module, item]));
  const declarations = new Map();
  const exports = {};
  for (const library of actualLibraries) {
    requireEvidence(library.version === audit.version && library.target === target && library.defExists && library.metadataFiles,
      target + '/' + library.module);
    const exported = new Set();
    if (library.candidateSymbols.length) {
      const metadata = await readFile(path.join(evidenceDirectory, target + '-' + library.module + '.metadata.txt'), 'utf8');
      declarations.set(library.module, metadata);
      for (const name of declaredNames(metadata, library.package)) if (names.has(name)) exported.add(name);
    }
    exports[library.package] = exported;
  }
  for (const packageName of ['kotlinx.cinterop', 'kotlin', 'kotlin.collections', 'kotlin.io',
    'kotlin.ranges', 'kotlin.sequences', 'kotlin.text', 'kotlin.annotation', 'kotlin.comparisons']) {
    exports[packageName] = new Set([...declaredNames(standard, packageName)].filter(name => names.has(name)));
  }

  for (const row of rows) {
    if (row.targets[target].status === 'CXX_PATH_NEEDS_SEPARATE_SUPPORT') continue;
    const result = row.targets[target];
    const functions = result.wrapperChains.filter(item => item.possibleHeaders.length);
    const values = result.declarationCandidates.filter(item => item.documents.length && item.possibleHeaders.length);
    requireEvidence(functions.length === 1 || functions.length === 0 && values.length === 1, target + '/' + row.symbol);
    const item = functions[0] ?? values[0];
    const library = modules.get(item.module);
    const shortName = item.kotlinName?.split('.').at(-1) ?? row.symbol;
    const sdkDeclarations = result.installedSdkDeclarations ?? [];
    const family = sdkDeclarations[0]?.family ?? (row.ruleHeader.includes('/hmscore_sdk_c/') ? 'hms' : 'openharmony');
    const allHeaders = [...new Set(item.possibleHeaders.map(header => header.replace(/^usr\/include\//, '')))];
    const posixHeader = row.ruleHeader.split('/ndk_musl_include/')[1];
    const header = sdkDeclarations[0]?.header ?? (posixHeader && allHeaders.includes(posixHeader) ? posixHeader : null)
      ?? (allHeaders.length === 1 ? allHeaders[0] : null);
    requireEvidence(header && library?.package, target + '/' + row.symbol + ' header');

    let kind = 'VALUE', bridge = item.bridge, nativeSymbol = row.symbol;
    let members, registrations;
    if (functions.length) kind = 'FUNCTION';
    else if (row.signature.startsWith('typedef ')) {
      kind = 'CALLBACK';
      registrations = callbackRegistrations(declarations.get(item.module), library.package, row.symbol);
    }
    else if (row.type === 'struct') {
      kind = 'STRUCT';
      const metadata = declarations.get(item.module);
      const structure = metadata.match(new RegExp('^ {4}public final class [A-Za-z0-9_/]*/' + row.symbol +
        ' : kotlinx/cinterop/CStructVar \{\n([\\s\\S]*?)^ {4}\}', 'm'));
      requireEvidence(structure, target + '/' + row.symbol + ' structure fields');
      members = [...new Set([...structure[1].matchAll(/^ {6}public final (?:var|val) ([A-Za-z_]\w*):/gm)].map(match => match[1]))].sort();
    }
    else if (item.documents.some(line => line.includes('cinterop/CPointer<kotlinx/cinterop/CFunction<'))) {
      const alias = row.signature.match(/^#define\s+([A-Za-z_]\w*)\s+([A-Za-z_]\w*)$/);
      requireEvidence(alias?.[1] === row.symbol, target + '/' + row.symbol + ' macro');
      const metadata = declarations.get(item.module);
      const line = metadata.indexOf(item.documents[0].split(':', 1)[0] + ':');
      const id = metadata.slice(line, line + 1200).match(/\n\s*@kotlinx\/cinterop\/internal\/CCall\(id = "([\w]+)"\)/)?.[1];
      const ir = await readFile(path.join(evidenceDirectory, target + '-' + item.module + '.0.ll'), 'utf8');
      const wrapper = id && ir.match(new RegExp('^@' + id + '\\s*=.*?global ptr @([\\w.$-]+)', 'm'))?.[1];
      const start = wrapper && ir.indexOf('@' + wrapper + '(');
      const body = start > 0 ? ir.slice(start, ir.indexOf('\n}', start)) : '';
      requireEvidence(wrapper && body.split('\n').some(line => line.trim() === 'ret ptr @' + alias[2]), target + '/' + row.symbol + ' getter target');
      kind = 'FUNCTION_POINTER';
      bridge = id;
      nativeSymbol = alias[2];
    }
    exports[library.package].add(shortName);
    const name = library.package + '.' + shortName;
    const key = JSON.stringify([abi, name, row.symbol, row.ruleHeader, row.type, row.signature]);
    if (seen.has(key)) continue;
    seen.add(key);
    bindings.push({ abi, name, kind, symbol: row.symbol, nativeSymbol, family, header,
      rulePath: row.ruleHeader, ruleType: row.type, ruleSignature: row.signature, module: item.module,
      ...(bridge ? { bridge } : {}), ...(members ? { members } : {}), ...(registrations?.length ? { registrations } : {}) });
  }
  exportsByTarget[abi] = Object.fromEntries(Object.entries(exports).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, values]) => [key, [...values].sort()]));
}
const data = {
  schemaVersion: 1, version: audit.version, archiveSha256: audit.archiveSha256,
  releaseAuditSha256: sha256(auditBytes), exportsByTarget, bindings,
};
await writeFile(outputPath, JSON.stringify(data, null, 2) + '\n');
