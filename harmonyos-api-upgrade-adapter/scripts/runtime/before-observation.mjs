import path from 'node:path';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { requireValue, textValue } from './contracts.mjs';
import { fingerprint, inside, readJson, writeJson } from './io.mjs';
import { preflight } from './preflight.mjs';
import { installAndVerify, requireCommandSuccess } from './install.mjs';
import { workerArgs, toolWorkingDirectory } from './runs.mjs';
import { runProcess } from '../shared/platform/process.mjs';
import { startupLayoutSamples } from './before-case-design.mjs';

export async function observeBefore(config, evidenceDirectory, { invoke = runProcess } = {}) {
  requireValue(config?.mode === 'COMPARE' && textValue(config.packagesDirectory) && textValue(config.device?.instance),
    '原包观察需要已选定的COMPARE设备、实例及归档目录');
  const directory = path.resolve(evidenceDirectory);
  await mkdir(directory, { recursive: true });
  const output = await mkdtemp(path.join(directory, 'before-observation-'));
  const file = path.join(output, 'observation.json');
  const result = { schemaVersion: 1, status: 'RUNNING', device: config.device, acceptance: false, commands: [] };
  await writeJson(file, result, true);
  try {
    const pkgFile = await inside(config.packagesDirectory, path.join('before', 'package.json'));
    const pkg = await readJson(pkgFile);
    requireValue(pkg.phase === 'before' && pkg.original === true && pkg.evidenceVersion === 2 && pkg.buildBinding,
      '需要独立归档的原始before构建');
    result.beforePackageSha256 = await fingerprint(pkgFile);
    const artifacts = [];
    for (const artifact of pkg.artifacts) {
      const file = await inside(config.packagesDirectory, artifact.path);
      requireValue(await fingerprint(file) === artifact.sha256, 'before产物哈希漂移');
      artifacts.push(file);
    }
    result.preflight = await preflight({ ...config, phases: ['before'], probe: false }, { invoke });
    requireValue(result.preflight.status === 'READY', result.preflight.reason);
    async function command(executable, args) {
      const response = await invoke(executable, args, { cwd: toolWorkingDirectory, timeoutMs: 60_000 });
      result.commands.push({ executable, args, ...response }); await writeJson(file, result);
      return response;
    }
    result.installed = await installAndVerify({ hdc: config.hdc, serial: config.device.serial,
      artifacts, expected: pkg.rawIdentity, command });
    const request = path.join(output, 'request.json');
    await writeJson(request, { output, device: config.device, hdc: config.hdc, package: pkg }, true);
    requireCommandSuccess(await command(result.preflight.python, workerArgs('observe-before', request)), '观察原包页面');
    result.evidence = {};
    for (const name of [...startupLayoutSamples, 'layout.json']) {
      try {
        const file = await inside(output, name), layout = await readJson(file);
        requireValue(layout && typeof layout === 'object' && !Array.isArray(layout), '原包布局树无效');
        result.evidence[name] = await fingerprint(file);
      } catch (error) {
        if (error.code !== 'ENOENT' || name === 'layout.json') throw error;
      }
    }
    result.evidence['screen.jpeg'] = await fingerprint(await inside(output, 'screen.jpeg'));
    result.status = 'OBSERVED';
  } catch (error) {
    result.status = 'BLOCKED'; result.reason = error.message;
    if (/10106102|screen is locked|unlock screen failed|设备.*锁屏/i.test(error.message))
      result.reasonCode = 'DEVICE_LOCKED';
  }
  await writeJson(file, result);
  return { ...result, file };
}
