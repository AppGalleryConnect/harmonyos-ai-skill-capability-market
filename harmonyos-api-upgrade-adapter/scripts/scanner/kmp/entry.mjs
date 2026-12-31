import { open, realpath } from 'node:fs/promises';
import { inside, relativeSource } from '../../shared/platform/source-scope.mjs';

async function kotlinJsArtifacts(project, signal) {
  const artifacts = [];
  for (const declaration of project.sourceFiles ?? []) {
    if (!declaration.endsWith('.d.ts')) continue;
    signal.throwIfAborted();
    try {
      const file = await realpath(declaration.slice(0, -5) + '.js');
      if (!inside(project.root, file)) continue;
      const handle = await open(file);
      let text;
      try {
        const bytes = Buffer.alloc(128 * 1024);
        const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
        text = bytes.toString('utf8', 0, bytesRead);
      } finally { await handle.close(); }
      if (/^\/\/region block: (?:imports|pre-declaration)\b/m.test(text) &&
          /\binitMetadataFor(?:Class|Object|Interface)\(/.test(text))
        artifacts.push({ declaration: relativeSource(project.root, declaration), path: relativeSource(project.root, file) });
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EISDIR', 'EACCES', 'EPERM'].includes(error.code)) throw error;
    }
  }
  return artifacts;
}

export function failure(gaps, status = 'NOT_SCANNED', artifacts = []) {
  return { matches: [], summary: { status, scannedFileCount: 0,
    ...(artifacts.length ? { kotlinJs: artifacts } : {}), gaps: Array.isArray(gaps) ? gaps : [gaps] } };
}

export function isKmpCApi(api) {
  return String(api.implementLanguage).toLowerCase() === 'c' && /^[A-Za-z_]\w*$/.test(api.interfaceName ?? '') &&
    !api.completePath?.includes('/cpp/');
}

// Native links and Kotlin/JS are independent. A declaration alone never opens a Gradle project.
async function nativeScope(project, modules, signal, options, rules) {
  const { readKmpHost } = await import('../../shared/platform/kmp-host.mjs');
  const host = await readKmpHost(project.root, modules, signal, options);
  if (!options.modelFile && !host.legacyLibrary && !host.consumers.length) return null;
  signal.throwIfAborted();
  options.includeGenerated = rules.some(rule => rule.affectedApis?.some(isKmpCApi));
  const { discoverKmpSources } = await import('../../shared/platform/kmp-sources.mjs');
  return discoverKmpSources(project.root, modules, signal, options, host);
}

async function scan(project, rules, toolchain, signal, nativeBuilds, modules, checkNative) {
  const options = { modelFile: project.kmpModel, hostProduct: project.product?.name, nativeBuilds,
    restricted: project.sourceScope?.restricted };
  if (options.modelFile && options.restricted)
    return failure('当前扫描范围受限，Kotlin 补扫未执行', 'SKIPPED');
  const [scope, js] = await Promise.all([checkNative ? nativeScope(project, modules, signal, options, rules) : null,
    kotlinJsArtifacts(project, signal)]);
  if (!scope && !js.length) return null;
  const jsGaps = js.map(item => `Kotlin/JS 生成产物未扫描：${item.path}。其类型声明 ${item.declaration} 属于宿主扫描范围。`);
  if (options.restricted || scope?.roots?.some(root => modules.some(module => module.name === root.alias)))
    return failure(['当前扫描范围受限或源码根标识冲突，Kotlin 补扫未执行', ...jsGaps], 'SKIPPED', js);
  if (!scope?.moduleRoot) return failure([...(scope?.gaps ?? []), ...jsGaps], 'NOT_SCANNED', js);
  signal.throwIfAborted();
  const { scanKotlin } = await import('./kmp.mjs');
  return scanKotlin({ project, modules, scope, rules, toolchain, signal, options, js, jsGaps });
}

export async function scanKmp(project, rules, toolchain, timeoutMs = 15_000, nativeBuilds = []) {
  let timer;
  try {
    const modules = project.selectedModules ?? project.modules ?? [];
    const checkNative = Boolean(project.kmpModel) || modules.some(module => module.hasNativeConfig !== false);
    if (!checkNative && !project.sourceFiles?.some(file => file.endsWith('.d.ts'))) return null;
    const controller = new AbortController();
    return await Promise.race([
      scan(project, rules, toolchain, controller.signal, nativeBuilds, modules, checkNative),
      new Promise(resolve => {
        timer = setTimeout(() => {
          controller.abort();
          resolve(failure('Kotlin 补扫超时，已保留有效的宿主结果', 'TIMED_OUT'));
        }, timeoutMs);
      }),
    ]);
  } catch (error) {
    return failure(`Kotlin 补扫未完成：${error.code ?? error.message}`, 'FAILED');
  } finally {
    clearTimeout(timer);
  }
}
