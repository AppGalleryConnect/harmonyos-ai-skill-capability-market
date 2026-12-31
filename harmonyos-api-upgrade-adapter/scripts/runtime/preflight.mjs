import path from 'node:path';
import { runProcess } from '../shared/platform/process.mjs';
import { requireValue, textValue } from './contracts.mjs';
import { readJson } from './io.mjs';
import { workerArgs, toolWorkingDirectory, comparisonBasis } from './runs.mjs';
import { requireCommandSuccess } from './install.mjs';
import { ensureEnvironment } from './environment.mjs';

export function checkInstallConditions(packages, device, phases) {
  for (const phase of phases) {
    const pkg = packages[phase];
    requireValue(pkg?.artifacts?.length, `${phase}: 缺少阶段包`);
    requireValue(device.kind !== 'physical' || pkg.artifacts.every(a => a.signed === true),
      `${phase}: 真机缺少已有签名产物；不会自动签名`);
  }
  if (phases.includes('before') && phases.includes('after')) {
    requireValue(packages.before.rawIdentity.bundle === packages.after.rawIdentity.bundle &&
      packages.before.module === packages.after.module && packages.before.product === packages.after.product &&
      packages.before.ability === packages.after.ability, '两个阶段包不是同一应用/模块');
    const a = packages.before.rawIdentity, b = packages.after.rawIdentity;
    requireValue(a.target !== b.target || !a.targetApi || !b.targetApi || a.targetApi === b.targetApi,
      '包内 API 级别与 target 编码相互矛盾');
    requireValue(packages.before.rawIdentity.compatible === packages.after.rawIdentity.compatible,
      '前后compatible不一致，需先核对升级方案与阶段包');
  }
}

// Read-only apart from an explicit device probe's temporary evidence. Never pip-install,
// install an app, change signing, choose another device, or silently change test mode.
export async function preflight(config, { invoke = runProcess, environmentOptions = {} } = {}) {
  const result = { schemaVersion: 1, status: 'RUNNING', checks: [], startedAt: new Date().toISOString() };
  let stage = 'configuration';
  async function command(executable, args) {
    const output = await invoke(executable, args, { cwd: toolWorkingDirectory, timeoutMs: 60_000 });
    result.checks.push({ stage, executable, args, ...output });
    requireCommandSuccess(output, executable);
    return output.stdout;
  }
  try {
    requireValue(config && (config.python === undefined || textValue(config.python)) && textValue(config.hdc) &&
      textValue(config.device?.serial) && textValue(config.device.api) &&
      ['physical', 'emulator'].includes(config.device.kind), '预检需要明确Python/HDC、设备序列号、类型和系统API');
    if (config.packagesDirectory) {
      stage = 'packages';
      const phases = config.phases ?? (config.mode === 'AFTER_ONLY' ? ['after'] : ['before', 'after']);
      requireValue(Array.isArray(phases) && phases.length && new Set(phases).size === phases.length &&
        phases.every(p => ['before', 'after'].includes(p)), '预检阶段无效');
      const packages = {};
      for (const phase of phases) packages[phase] = await readJson(path.join(config.packagesDirectory, phase, 'package.json'));
      checkInstallConditions(packages, config.device, phases);
      result.comparisonBasis = comparisonBasis(packages, config.mode);
    }
    stage = 'device';
    const targets = await command(config.hdc, ['list', 'targets']);
    requireValue(targets.split(/\s+/).includes(config.device.serial), '指定设备不在线');
    const api = await command(config.hdc, ['-t', config.device.serial, 'shell', 'param', 'get', 'const.ohos.apiversion']);
    requireValue(api.trim() === config.device.api, '设备系统API不一致');
    stage = 'python';
    let python = config.python;
    if (!python) {
      requireValue(config.mode === 'COMPARE', '仅前后对比验证自动读取共享环境；其他验证方式须在执行配置中指定已有 python');
      result.userEnvironment = await ensureEnvironment({}, { ...environmentOptions, invoke });
      requireValue(result.userEnvironment.status === 'READY', '先征得用户下载同意，再运行 environment --install --download-consent <答复JSON>；拒绝则跳过设备验证，继续其他流程: ' + result.userEnvironment.reason);
      python = result.userEnvironment.python;
    }
    result.python = python;
    result.environment = JSON.parse(await command(python, workerArgs('environment')));
    if (config.probe === true) {
      stage = 'driver';
      result.driver = JSON.parse(await command(python, workerArgs('probe', config.device.serial, '--hdc', config.hdc)));
    }
    result.status = 'READY';
  } catch (error) {
    result.status = 'BLOCKED'; result.stage = stage; result.reason = error.message;
  }
  result.finishedAt = new Date().toISOString();
  return result;
}
