import path from 'node:path';
import { relativePathInside } from '../shared/platform/paths.mjs';

const controls = new Set(['Text', 'Button', 'TextInput', 'TextArea', 'Search', 'Span', 'Toggle',
  'Checkbox', 'Radio', 'MenuItem', 'Hyperlink', 'tabBar']);
const properties = new Set(['placeholder', 'hint', 'message', 'title', 'content', 'description', 'text']);

export function uiResourceContext(root, configs, registries) {
  const modules = [...registries].sort((a, b) => b.main.length - a.main.length);
  const moduleFor = file => modules.find(({ main }) => relativePathInside(path.dirname(main), file) !== null);
  const strings = new Map();
  for (const [file, data] of configs) {
    const rel = relativePathInside(root, file);
    if (rel === null || !Array.isArray(data?.string)) continue;
    const parts = rel.split(/[\\/]/);
    const qualifier = parts.at(-3);
    if (parts.at(-1) !== 'string.json' || parts.at(-2) !== 'element' || parts.at(-4) !== 'resources' ||
        !qualifier || parts.length < 5) continue;
    const registry = moduleFor(file);
    const shared = parts[0] === 'AppScope';
    const module = registry?.module ?? (shared ? 'AppScope' : null);
    const sourceSet = parts.at(-5);
    for (const { name, value } of data.string.filter(item => item && typeof item.name === 'string' && typeof item.value === 'string')) {
      if (!strings.has(name)) strings.set(name, []);
      strings.get(name).push({ module, sourceSet, qualifier, value, path: rel });
    }
  }
  return { moduleFor, strings };
}

export function hintsForModel(root, model, { moduleFor, strings }) {
  const tokens = model.tokens, module = moduleFor(path.resolve(root, model.path))?.module ?? null;
  const hints = [];
  function add(component, attribute, index, end) {
    const token = tokens[index];
    if (!token || index >= end) return;
    const source = { path: model.path, line: model.text.slice(0, token.start).split('\n').length, module, component,
      ...(attribute ? { attribute } : {}) };
    if (token.kind === 'string' && index + 1 === end) {
      hints.push({ ...source, text: token.value });
    } else if (token.value === '$r' && tokens[index + 1]?.value === '(') {
      const close = model.pairs.get(index + 1);
      const reference = close === index + 3 && index + 4 === end && tokens[index + 2]?.kind === 'string'
        ? tokens[index + 2].value : null;
      const name = /^app\.string\.([^.]+)$/.exec(reference ?? '')?.[1];
      const candidates = name ? [...(strings.get(name) ?? [])].sort((a, b) =>
        Number(b.module === module) - Number(a.module === module)) : [];
      hints.push({ ...source, resource: reference, candidates,
        ...(!name ? { reason: reference ? 'UNSUPPORTED_RESOURCE' : 'DYNAMIC_RESOURCE' }
          : !candidates.length ? { reason: 'RESOURCE_NOT_FOUND' } : {}) });
    }
  }
  // Split only top-level arguments/properties; nested UI calls own their own hints.
  function* ranges(first, last) {
    for (let index = first; index < last; index++) {
      if (tokens[index].kind === 'punctuation' && tokens[index].value === ',') {
        yield [first, index];
        first = index + 1;
      } else if (model.pairs.has(index)) index = model.pairs.get(index);
    }
    if (first < last) yield [first, last];
  }
  const declarationNames = new Set(model.declarations.map(item => item.nameIndex));
  for (let i = 0; i < tokens.length - 1; i++) {
    const component = tokens[i].value, close = model.pairs.get(i + 1);
    if (tokens[i].kind !== 'identifier' || !controls.has(component) || tokens[i + 1].value !== '(' ||
        close === undefined || declarationNames.has(i) || (component === 'tabBar' && tokens[i - 1]?.value !== '.')) continue;
    for (const [first, last] of ranges(i + 2, close)) {
      if (tokens[first]?.value === '{' && model.pairs.get(first) === last - 1) {
        for (const [key, end] of ranges(first + 1, last - 1)) {
          if (properties.has(tokens[key].value) && tokens[key + 1]?.value === ':')
            add(component, tokens[key].value, key + 2, end);
        }
      } else if (first === i + 2) add(component, null, first, last);
    }
  }
  return hints;
}
