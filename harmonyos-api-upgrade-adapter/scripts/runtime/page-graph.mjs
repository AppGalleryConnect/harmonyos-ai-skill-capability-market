import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { parseJson5 } from '../shared/format/json5.mjs';
import { listFiles, resolveInside } from '../shared/io/fs-utils.mjs';
import { relativePathInside, portablePath } from '../shared/platform/paths.mjs';
import { sourceModel } from './page-source.mjs';
import { pageIdentity } from './page-model.mjs';
import { uiResourceContext } from './ui-resources.mjs';

const skip = new Set(['node_modules', 'oh_modules', 'build', '.git', '.hvigor', '.idea', '.preview', 'dist', '.onemulti', 'out']);
const native = portable => path.join(...portablePath(portable).split('/'));
const relative = (root, file) => relativePathInside(root, file);
const parentModule = file => {
  let current = path.dirname(file);
  while (path.dirname(current) !== current) {
    if (path.basename(current) === 'resources' && path.basename(path.dirname(current)) === 'main') return path.resolve(current, '..', '..', '..');
    current = path.dirname(current);
  }
  return null;
};

export async function scanPageGraph(project, { includeUiResources = false } = {}) {
  const root = await realpath(path.resolve(project));
  const files = await listFiles(root, file => /\.(?:ets|json|json5)$/i.test(file), directory => !skip.has(path.basename(directory)));
  const models = new Map(), configs = new Map(), unresolved = [], nodes = new Map(), edges = [], pages = [], registries = [];
  for (const file of files) {
    const rel = relative(root, file);
    try {
      const text = await readFile(file, 'utf8');
      if (path.extname(file).toLowerCase() === '.ets') models.set(rel, sourceModel(text));
      else {
        try { configs.set(file, parseJson5(text)); }
        catch { if (['module.json5', 'route_map.json', 'main_pages.json'].includes(path.basename(file))) unresolved.push({ reason: 'invalid-registry', evidence: { file: rel, line: 1 } }); }
      }
    } catch (error) { unresolved.push({ reason: `source-unreadable:${error.code}`, evidence: { file: rel, line: 1 } }); }
  }
  const routeIndex = new Map(), pageToNode = new Map(), builders = new Map();
  function add(node) { if (!nodes.has(node.id)) nodes.set(node.id, node); }
  function indexRoute(name, id) { routeIndex.set(name, [...new Set([...(routeIndex.get(name) ?? []), id])]); }
  let routeMapFiles = 0;
  for (const [file, data] of configs) if (Array.isArray(data?.routerMap)) {
    routeMapFiles++;
    const moduleRoot = parentModule(file);
    if (!moduleRoot) { unresolved.push({ reason: 'route-map-module-unknown', evidence: { file: relative(root, file), line: 1 } }); continue; }
    const module = relative(root, moduleRoot);
    for (const entry of data.routerMap) {
      if (!entry || typeof entry.name !== 'string') continue;
      let page = null;
      try { if (typeof entry.pageSourceFile === 'string') page = relative(root, resolveInside(moduleRoot, native(entry.pageSourceFile))); }
      catch { unresolved.push({ reason: 'route-source-outside-module', target: entry.name, evidence: { file: relative(root, file), line: 1 } }); }
      const id = `route:${module}:${entry.name}`;
      add({ id, kind: 'route', name: entry.name, page, module, builder: entry.buildFunction ?? null, entry: false });
      indexRoute(entry.name, id);
      if (page) pageToNode.set(pageIdentity(page), id);
      if (typeof entry.buildFunction === 'string') builders.set(entry.buildFunction, [...(builders.get(entry.buildFunction) ?? []), id]);
    }
  }
  for (const [file, data] of configs) if (path.basename(file) === 'module.json5' && data?.module) {
    const main = path.dirname(file), module = relative(root, path.resolve(main, '..', '..')), ref = data.module.pages;
    let routes = null;
    if (typeof ref === 'string' && ref.startsWith('$profile:')) {
      try { routes = configs.get(resolveInside(main, path.join('resources', 'base', 'profile', ref.slice(9) + '.json')))?.src; } catch { /* recorded below */ }
    }
    if (!Array.isArray(routes)) { unresolved.push({ reason: 'page-registry-unavailable', evidence: { file: relative(root, file), line: 1 } }); routes = []; }
    routes = routes.filter(route => typeof route === 'string');
    registries.push({ main, module, routes });
    const launchPages = new Set();
    for (const [source, model] of models) if (relativePathInside(main, path.resolve(root, native(source))) !== null)
      for (let i = 0; i < model.tokens.length - 2; i++) if (model.tokens[i].value === 'loadContent' && model.tokens[i + 1].value === '(' && model.tokens[i + 2].kind === 'string') launchPages.add(model.tokens[i + 2].value);
    for (const name of routes) {
      let page;
      try { page = relative(root, resolveInside(main, path.join('ets', native(name + '.ets')))); } catch { continue; }
      const id = `entry:${module}:${name}`;
      add({ id, kind: 'entry', name, page, module, builder: null, entry: launchPages.size ? launchPages.has(name) : name === routes[0], entryConfidence: launchPages.size ? 'loadContent' : 'first-registered-page' });
      indexRoute(name, id); pageToNode.set(pageIdentity(page), id);
    }
  }
  for (const [file, model] of models) {
    const registry = registries.filter(reg => relativePathInside(reg.main, path.resolve(root, native(file))) !== null).sort((a, b) => b.main.length - a.main.length)[0];
    for (const declaration of model.declarations.filter(d => d.kind === 'struct')) {
      const before = model.tokens.slice(0, declaration.nameIndex - 1);
      let entry = false;
      for (let i = before.length - 1; i >= 1; i--) {
        if (before[i].value === ')') {
          const pair = [...model.pairs].find(([, close]) => close === i);
          if (pair) { i = pair[0]; continue; }
        }
        if (['}', '{', ';', 'struct'].includes(before[i].value)) break;
        if (before[i].value === 'Entry' && before[i - 1].value === '@') { entry = true; break; }
      }
      const nav = model.tokens.some((token, i) => token.kind === 'identifier' && token.value === 'NavDestination' && model.tokens[i + 1]?.value === '(' && declaration.start < token.start && token.end < declaration.end);
      if (!entry && !nav) continue;
      const registered = registry?.routes.find(route => pageIdentity(relative(root, path.join(registry.main, 'ets', native(route + '.ets')))) === pageIdentity(file));
      pages.push({ path: file, component: declaration.name, kind: entry ? 'entry' : 'nav-destination', module: registry?.module ?? null,
        registeredRoute: registered ?? null, confidence: registered ? 'registered' : entry ? 'entry-unregistered' : 'heuristic' });
      if (!pageToNode.has(pageIdentity(file))) {
        const id = `page:${file}`;
        add({ id, kind: entry ? 'entry' : 'nav-destination', name: declaration.name, page: file, module: registry?.module ?? null, entry: entry && !registry, builder: null });
        pageToNode.set(pageIdentity(file), id);
      }
    }
  }
  const seen = new Set();
  function emit(file, model, token, targetName, type) {
    const from = pageToNode.get(pageIdentity(file)) ?? `source:${file}`;
    add({ id: from, kind: 'source', name: path.basename(native(file)), page: file, module: null, entry: false, builder: null });
    const targets = routeIndex.get(targetName) ?? [];
    const evidence = { file, line: model.text.slice(0, token.start).split('\n').length, snippet: model.text.slice(token.start, token.start + 160).split('\n')[0] };
    if (targets.length !== 1) { unresolved.push({ source: file, target: targetName, type, reason: targetName === null ? 'dynamic-route' : targets.length ? 'duplicate-route-name' : 'route-not-found', evidence }); return; }
    const key = JSON.stringify([from, targets[0], type, file, evidence.line]);
    if (!seen.has(key)) { seen.add(key); edges.push({ from, to: targets[0], type, confidence: 'candidate', evidence }); }
  }
  const named = new Set(['pushPathByName', 'replacePathByName', 'pushDestination', 'pushPath']);
  const object = new Set(['pushUrl', 'replaceUrl', 'push', 'replace']);
  for (const [file, model] of models) for (let i = 0; i < model.tokens.length - 2; i++) {
    const token = model.tokens[i]; if (token.kind !== 'identifier' || model.tokens[i + 1].value !== '(') continue;
    if (named.has(token.value) || object.has(token.value)) {
      if (['push','replace'].includes(token.value)) {
        const receiver=model.tokens[i-1]?.value==='.'?model.tokens[i-2]?.value:null;
        const routerImport=model.imports.some(binding=>binding.local===receiver && (binding.source==='@ohos.router' || binding.original==='router' && binding.source==='@kit.ArkUI'));
        if (!routerImport) {
          unresolved.push({reason:'unverified-route-receiver',evidence:{file,line:model.text.slice(0,token.start).split('\n').length},type:token.value});
          continue;
        }
      }
      let name = null;
      if (named.has(token.value) && model.tokens[i + 2].kind === 'string') name = model.tokens[i + 2].value;
      else if (model.tokens[i + 2].value === '{') {
        for (let j = i + 3; j < Math.min(model.tokens.length, i + 100) && model.tokens[j].value !== '}'; j++) {
          if (['name', 'url'].includes(model.tokens[j].value) && model.tokens[j + 1]?.value === ':') { if (model.tokens[j + 2]?.kind === 'string') name = model.tokens[j + 2].value; break; }
        }
      }
      emit(file, model, token, name, token.value.startsWith('replace') ? 'replace' : 'push');
    }
    const targets = builders.get(token.value), caller = pageToNode.get(pageIdentity(file));
    if (caller && targets?.length) {
      if (targets.length !== 1) { unresolved.push({ reason: 'duplicate-builder', evidence: { file, line: model.text.slice(0, token.start).split('\n').length } }); continue; }
      const target = targets[0];
      if (pageIdentity(nodes.get(target).page ?? '') === pageIdentity(file)) continue;
      const evidence = { file, line: model.text.slice(0, token.start).split('\n').length, snippet: token.value + '(' };
      const key = JSON.stringify([caller, target, 'embed', file, evidence.line]);
      if (!seen.has(key)) { seen.add(key); edges.push({ from: caller, to: target, type: 'embed', confidence: 'candidate', evidence }); }
    }
  }
  const incoming = new Set(edges.map(edge => edge.to));
  return { schemaVersion: 1, pages, nodes: [...nodes.values()], edges, unresolved,
    ...(includeUiResources ? { uiResources: uiResourceContext(root, configs, registries) } : {}),
    orphanRoutes: [...nodes.values()].filter(node => node.kind === 'route' && !incoming.has(node.id)).map(node => node.id), routeMapFiles };
}
