import path from 'node:path';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { firstDifference } from './plan-difference.mjs';
import { resolveNavigation } from './page-cases.mjs';
import { isDeepStrictEqual } from 'node:util';
import { runProcess } from '../shared/platform/process.mjs';
import { assertionInputs } from './assertion-inputs.mjs';
import { validatePlan } from './contracts.mjs';
import { fingerprint, readJson } from './io.mjs';
import { caseFile, CASE_FORMAT, toolWorkingDirectory, workerArgs } from './runs.mjs';
import { requireCommandSuccess } from './install.mjs';

export async function readPreparedPlan(directory) {
  const plan = await readJson(path.join(directory, 'plan.json'));
  for (const [key, file] of Object.entries({ sources: 'sources.json', routeMap: 'route-map.json',
    spec: 'test-spec.json', cases: 'test-cases.json' })) {
    let current;
    try { current = await readJson(path.join(directory, file)); }
    catch (error) { if (error.code === 'ENOENT' && !plan.requireDraftInputs) continue; throw error; }
    if (key === 'cases') current = resolveNavigation(current, plan.routeMap);
    if (!isDeepStrictEqual(plan[key], current)) throw new Error(
      `${file} 与 plan.json 不一致，请重新运行 assemble：${JSON.stringify(firstDifference(plan[key], current, key))}`);
  }
  return plan;
}

// Each entry names the observed page and the exact branch/action that uses it.
export async function checkTargetLayouts(directory, python, invoke = runProcess, resolvedCases) {
  const index = path.resolve(directory, 'target-layouts.json');
  try { await access(index); } catch (error) {
    if (error.code === 'ENOENT') return 0;
    throw error;
  }
  const executable = python || process.env.RUNTIME_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const temp = await mkdtemp(path.join(os.tmpdir(), 'api-layout-check-'));
  try {
    const file = path.join(temp, 'cases.json');
    const cases = resolvedCases ?? resolveNavigation(await readJson(path.resolve(directory, 'test-cases.json')),
      await readJson(path.resolve(directory, 'route-map.json')));
    await writeFile(file, JSON.stringify(cases));
    const result = await invoke(executable, workerArgs('target-layouts', index, '--cases-file', file),
      { cwd: toolWorkingDirectory, timeoutMs: 30_000 });
    requireCommandSuccess(result, '已有布局与分支操作');
    return JSON.parse(result.stdout).checked;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

// Syntax and observation provenance only. No Hypium import or device operation.
export async function checkScripts(directory, python, { invoke = runProcess } = {}) {
  const planFile = path.resolve(directory, 'plan.json'), plan = await readPreparedPlan(directory);
  validatePlan(plan);
  const inputs = [];
  for (const c of plan.cases.cases) {
    const file = path.resolve(directory, caseFile(c.id, CASE_FORMAT));
    const result = await invoke(python, workerArgs('check', file, await fingerprint(file), planFile, c.id),
      { cwd: toolWorkingDirectory, timeoutMs: 30_000 });
    requireCommandSuccess(result, `用例预检查 ${c.id}`);
    inputs.push(...assertionInputs(c, await readJson(file)));
  }
  const checkedTargetLayouts = await checkTargetLayouts(directory, python, invoke, plan.cases);
  return { status: 'CHECKED', checkedTargetLayouts, cases: plan.cases.cases.length, acceptance: false, assertionInputs: inputs };
}
