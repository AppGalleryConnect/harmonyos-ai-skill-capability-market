import { readFile, realpath } from 'node:fs/promises';
import { runtimeLocations } from './source-location.mjs';
import path from 'node:path';
import { requireValue, createSource } from './contracts.mjs';
import { scanPageGraph } from './page-graph.mjs';
import { sourceModel } from './page-source.mjs';
import { pageIdentity } from './page-model.mjs';
import { listFiles, sha256 } from '../shared/io/fs-utils.mjs';
import { parseCodeLocation, portablePath, relativePathInside } from '../shared/platform/paths.mjs';
import { resolveProjectRoot } from '../shared/platform/project-root.mjs';
import { hintsForModel } from './ui-resources.mjs';

const extensions = ['.ets', '.ts', '.tsx', '.js', '.jsx'];
const ignored = new Set(['.git', 'node_modules', 'oh_modules', 'build', 'out', '.hvigor', '.preview', '.idea', 'dist', '.onemulti']);
const escapeRegex = name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function entryPaths(graph, targetPage, platform = process.platform) {
  const targets = graph.nodes.filter(node => node.page && pageIdentity(node.page, platform) === pageIdentity(targetPage, platform));
  const result = [], queue = targets.map(node => ({ node, nodes: [node.id], edges: [] }));
  for (let index = 0; index < queue.length && index < 2000; index++) {
    const current = queue[index];
    if (current.node.entry) { result.push({ entry: current.node.id, nodes: [...current.nodes].reverse(), edges: [...current.edges].reverse() }); continue; }
    for (const edge of graph.edges.filter(edge => edge.to === current.node.id && !current.nodes.includes(edge.from))) {
      const node = graph.nodes.find(node => node.id === edge.from);
      if (node) queue.push({ node, nodes: [...current.nodes, node.id], edges: [...current.edges, edge] });
    }
  }
  return result;
}

async function traceContext(projectRoot) {
  const root = await realpath(await resolveProjectRoot(projectRoot));
  const files = await listFiles(root, file => extensions.includes(path.extname(file).toLowerCase()), directory => !ignored.has(path.basename(directory)));
  const models = new Map();
  for (const candidate of files) {
    const physical = await realpath(candidate), rel = relativePathInside(root, physical);
    if (rel !== null) models.set(pageIdentity(rel), { ...sourceModel(await readFile(physical, 'utf8')), path: rel });
  }
  return { root, models, kotlin: new Map(), graph: await scanPageGraph(root, { includeUiResources: true }), hints: new Map() };
}

export async function tracePages(projectRoot, sources, { taskFile, projectKey } = {}) {
  requireValue(Array.isArray(sources) && sources.length, '缺少sources.json来源');
  const context = await traceContext(projectRoot), cache = new Map(), entries = [];
  for (const source of sources) {
    const rebuilt = createSource(Buffer.from(source.csvBase64, 'base64'), source.sourceId,
      source.rows.filter(row => row.selected).map(row => row.rowId), { encoding: source.encoding });
    requireValue(JSON.stringify(source) === JSON.stringify(rebuilt), '白盒来源身份已变化');
    const resolve = await runtimeLocations(context.root, { taskFile, projectKey, source });
    for (const row of source.rows.filter(row => row.selected)) {
      const entry = { sourceId: source.sourceId, rowId: row.rowId, codeLocation: row.codeLocation };
      entries.push(entry);
      // Only host locations share results across sources. Each KMP row must
      // pass its own CSV and task checks, even when the alias is identical.
      if (cache.has(row.codeLocation)) {
        Object.assign(entry, cache.get(row.codeLocation));
        continue;
      }
      let parsed;
      try {
        parsed = await resolve({ location: row.codeLocation, rowId: row.rowId });
        if (parsed.kotlin) {
          entry.facts = await kotlinFacts(context, parsed);
          continue;
        }
      } catch (error) {
        entry.sourceUnavailable = true;
        entry.reason = error.message;
        continue;
      }
      try { cache.set(row.codeLocation, { facts: traceResolved(context, parsed, row.codeLocation) }); }
      catch (error) { cache.set(row.codeLocation, { reason: error.message }); }
      Object.assign(entry, cache.get(row.codeLocation));
    }
  }
  return { schemaVersion: 1, projectRoot: context.root, sources: sources.map(s => ({ sourceId: s.sourceId, sha256: s.sha256 })),
    entries, note: '静态候选与源码事实；不证明设备可达或业务功能已执行。缺口保留全部原始行。' };
}

export async function tracePage(projectRoot, location, { taskFile, projectKey } = {}) {
  const context = await traceContext(projectRoot);
  const resolve = await runtimeLocations(context.root, { taskFile, projectKey });
  const parsed = await resolve({ location });
  return parsed.kotlin ? kotlinFacts(context, parsed) : traceResolved(context, parsed, location);
}

// A Kotlin source line is evidence of the call, not of a particular ArkTS consumer.
async function kotlinFacts(context, { absolutePath, file, line, column, kotlinModule }) {
  if (!context.kotlin.has(absolutePath)) {
    const bytes = await readFile(absolutePath);
    context.kotlin.set(absolutePath, { lines: bytes.toString('utf8').split(/\r?\n/), fileSha256: sha256(bytes) });
  }
  const { lines, fileSha256 } = context.kotlin.get(absolutePath);
  requireValue(line <= lines.length, 'Kotlin 行号超出文件范围');
  const anchor = { path: portablePath(file), line, column, text: lines[line - 1], kotlinModule, declaration: null };
  return { schemaVersion: 1, anchor, componentChain: [], references: [], pageCandidates: [], routeEdges: [], routeUnresolved: [],
    sourceEvidence: [{ path: anchor.path, startLine: line, endLine: line, text: anchor.text, fileSha256 }],
    unresolved: [{ reason: '需核查 Kotlin 调用经原生或 ArkTS 桥接到业务入口的实际消费链', anchor }] };
}

function traceResolved({ root, models, graph, hints = new Map() }, parsed, location) {
  const relative = relativePathInside(root, parsed.absolutePath); requireValue(relative && relative !== '.', '源码真实路径越出工程根目录');
  const model = models.get(pageIdentity(relative)); requireValue(model, '源码不在可分析文件范围');
  const lines = model.text.split(/\r?\n/); requireValue(parsed.line <= lines.length, '行号超出文件范围');
  const offset = model.text.split('\n').slice(0, parsed.line - 1).reduce((sum, line) => sum + line.length + 1, 0) +
    (parsed.column ? parsed.column - 1 : Math.max(0, lines[parsed.line - 1].search(/\S/)));
  const declaration = model.ownerAt(offset);
  const unresolved = [], references = [], pageCandidates = [], seen = new Set();
  const anchor = { path: portablePath(parseCodeLocation(location).file), projectRelative: relative, line: parsed.line, text: lines[parsed.line - 1], declaration: declaration ? { name: declaration.name, kind: declaration.kind, line: declaration.line } : null };
  if (!declaration) unresolved.push({ reason: '调用行不在可静态确定的struct或函数范围内', anchor });
  const queue = declaration ? [{ model, declaration, chain: [{ path: relative, line: declaration.line, name: declaration.name }] }] : [];
  function resolveImport(caller, name) {
    if (!name.startsWith('.')) return null;
    const base = path.resolve(root, path.dirname(caller.path), ...portablePath(name).split('/'));
    const options = [base, ...extensions.map(ext => base + ext), ...extensions.map(ext => path.join(base, 'index' + ext))];
    for (const option of options) {
      const rel = relativePathInside(root, option);
      if (rel !== null && models.has(pageIdentity(rel))) return models.get(pageIdentity(rel));
    }
    return null;
  }
  for (let index = 0; index < queue.length && index < 2000; index++) {
    const state = queue[index], key = JSON.stringify([pageIdentity(state.model.path), state.declaration.start]);
    if (seen.has(key)) continue; seen.add(key);
    const pages = graph.pages.filter(page => pageIdentity(page.path) === pageIdentity(state.model.path) &&
      (page.component === state.declaration.name || ['struct', 'class'].includes(state.declaration.kind) && page.component === state.declaration.name));
    for (const page of pages) if (!pageCandidates.some(candidate => candidate.path === page.path && candidate.name === page.component)) {
      const entries = entryPaths(graph, page.path);
      const uiHints = graph.uiResources ? [...new Set([page.path, ...state.chain.map(item => item.path)].map(file => pageIdentity(file)))]
        .flatMap(identity => {
          if (!hints.has(identity)) hints.set(identity, hintsForModel(root, models.get(identity), graph.uiResources));
          return hints.get(identity);
        }) : [];
      pageCandidates.push({ path: page.path, name: page.component, confidence: 'STATIC_REFERENCE_CHAIN', componentChain: state.chain, entryPaths: entries,
        ...(uiHints.length ? { uiHints: uiHints.slice(0, 50), ...(uiHints.length > 50 ? { omittedUiHints: uiHints.length - 50 } : {}) } : {}) });
      if (!entries.length) unresolved.push({ reason: '目标页面已找到，但尚无可核实的静态入口路径', path: page.path });
    }
    // 方法所属组件本身也是可反查的符号，局部变量不会改变所属范围。
    const parent = state.model.declarations.filter(d => d !== state.declaration && d.start <= state.declaration.start && d.end >= state.declaration.end)
      .sort((a, b) => a.end - a.start - (b.end - b.start))[0];
    if (parent) queue.push({ model: state.model, declaration: parent, chain: [...state.chain, { path: state.model.path, line: parent.line, name: parent.name }] });
    for (const caller of models.values()) {
      const names = [];
      if (caller === state.model) names.push({ local: state.declaration.name });
      else for (const binding of caller.imports) {
        const target = resolveImport(caller, binding.source);
        if (target !== state.model) continue;
        if (binding.original === state.declaration.name) names.push(binding);
        if (binding.original === 'default' && new RegExp(`export\\s+default\\s+(?:(?:class|function|struct)\\s+)?${escapeRegex(state.declaration.name)}\\b`).test(state.model.text)) names.push(binding);
        if (binding.original === '*') names.push({ ...binding, member: state.declaration.name });
      }
      for (let i = 0; i < caller.tokens.length; i++) {
        const token = caller.tokens[i]; if (token.kind !== 'identifier') continue;
        const binding = names.find(name => name.member ? token.value === name.member && caller.tokens[i - 1]?.value === '.' && caller.tokens[i - 2]?.value === name.local : token.value === name.local);
        if (!binding) continue;
        if (caller.declarations.some(d => d.nameIndex === i)) continue;
        const owner = caller.ownerAt(token.start); if (!owner) continue;
        if (caller === state.model && caller.tokens[i - 1]?.value === '.' && !['method', 'struct', 'class'].includes(state.declaration.kind)) continue;
        const line = caller.text.slice(0, token.start).split('\n').length;
        references.push({ path: caller.path, line, text: caller.text.split('\n')[line - 1].trim(), symbol: state.declaration.name, caller: owner.name });
        queue.push({ model: caller, declaration: owner, chain: [...state.chain, { path: caller.path, line, name: owner.name }] });
      }
    }
  }
  if (queue.length > 2000) unresolved.push({ reason: '引用链超过静态分析上限，需补充人工确认' });
  if (!pageCandidates.length) unresolved.push({ reason: '未找到可核实的页面消费链，可能为后台逻辑或动态引用', anchor });
  if (pageCandidates.length > 1) unresolved.push({ reason: '存在多个实际页面消费者，请分别保存路线' });
  const related = new Set([...seen].map(key => JSON.parse(key)[0]));
  const routeUnresolved = graph.unresolved.filter(item => item.evidence?.file && related.has(pageIdentity(item.evidence.file)));
  unresolved.push(...routeUnresolved);
  return { schemaVersion: 1, anchor, componentChain: pageCandidates.length === 1 ? pageCandidates[0].componentChain : [],
    sourceEvidence: declaration ? [{ path: relative, startLine: declaration.line, endLine: model.text.slice(0, declaration.end).split('\n').length,
      text: model.text.slice(declaration.start, declaration.end), fileSha256: sha256(model.text) }] : [],
    references, pageCandidates, routeEdges: graph.edges.filter(edge => related.has(pageIdentity(edge.evidence.file))), routeUnresolved,
    routeGraph: { routeMapFiles: graph.routeMapFiles, nodes: graph.nodes.length, edges: graph.edges.length, unresolved: graph.unresolved.length }, unresolved };
}
