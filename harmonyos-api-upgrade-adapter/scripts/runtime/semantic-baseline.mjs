import { trackRouteDependencies } from './route-dependencies.mjs';
import { checkBranchTriggers, checkObservedStartup, checkTargetLayouts } from './check-scripts.mjs';
import { assertionInputs } from './assertion-inputs.mjs';
import { beforeCaseDesign, startupLayoutSamples } from './before-case-design.mjs';
import { firstDifference } from './plan-difference.mjs';
import { readFile, realpath } from 'node:fs/promises';
import { checkPreparedPlan, planCoverage, requireCleanPlan, routeIssues } from './plan-issues.mjs';
import { readDraftPlan } from './page-cases.mjs';
import { runtimeLocations } from './source-location.mjs';
import path from 'node:path';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { samePath } from '../shared/platform/paths.mjs';
import { fingerprint, inside, readJson, writeJson } from './io.mjs';
import { requireValue, rowKey, textValue, validatePlan } from './contracts.mjs';
import { checkOriginalComparison, verifySmokeScope, recordImplementationBaseline } from './smoke-scope.mjs';
import { verifyPageScope, taskPageBinding } from './page-scope.mjs';

// Canonical objects, ordered arrays: field order is not a semantic change; branch order is.
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
export const semanticHash = value => sha256(JSON.stringify(canonical(value)));
const withoutRefs = ({ rowRefs, ...value }) => value;
function triggerMeaning(actions, version) {
  return actions?.map(({ op, args = [] }) => {
    if (version === 3 && op !== 'wait') return { op, values: args };
    if (op === 'wait' || op === 'click' || op === 'back') return { op };
    const operandCount = { input: 1, click_at: 2, repeat_click: 1, swipe: 2 }[op];
    return { op, values: operandCount ? args.slice(1, 1 + operandCount) : args };
  });
}
export function semanticUnits(plan, version = 1) {
  const units = {};
  for (const source of plan.sources) for (const row of source.rows.filter(r => r.selected)) {
    const key = rowKey({ sourceId: source.sourceId, rowId: row.rowId });
    const relevant = value => value.rowRefs?.some(ref => rowKey(ref) === key);
    units[key] = { sourceSha256: source.sha256,
      routes: plan.routeMap.routes.filter(relevant).map(route => ({ id: route.id, targetPage: route.targetPage,
        pageCompared: route.pageCompareRowRefs?.some(ref => rowKey(ref) === key) ?? false,
        ...(version === 1 ? { sourceEvidence: route.sourceEvidence,
          steps: route.steps.map(({ action, desc, expectPage, target }) => ({ action, desc, expectPage, target })) }
          : { steps: route.steps.map(({ action, expectPage, target, text, direction }) => ({ action, expectPage, target, text, direction })) }),
        blockedReason: route.blockedReason })),
      points: plan.spec.points.filter(relevant).map(withoutRefs),
      gaps: (plan.spec.gaps ?? []).filter(relevant).map(withoutRefs),
      pageGaps: (plan.routeMap.pageComparison?.gaps ?? []).filter(relevant).map(withoutRefs),
      allowedChanges: (plan.spec.allowedChanges ?? []).filter(relevant).map(withoutRefs),
      assertions: plan.cases.cases.flatMap(c => c.assertions.filter(relevant).map(a => {
        const b = c.branches?.find(b => b.id === a.branchId);
        return { caseId: c.id, type: c.type ?? 'functional', assertion: withoutRefs(a),
          ...(c.preconditions.deniedActions ? { deniedActions:c.preconditions.deniedActions } : {}),
          ...(c.preconditions.loggedInAnchor ? { loggedInAnchor:c.preconditions.loggedInAnchor } : {}),
          ...((b?.loginRequired ?? c.preconditions.loginRequired) ? { loginRequired:true } : {}),
          ...(b?.retryAnchor ? { retryAnchor:b.retryAnchor } : {}),
          ...(c.preconditions.startupPopups ? { startupPopups: c.preconditions.startupPopups } : {}),
          ...(b ? { branch: { id: b.id, pointId: b.pointId, routeId: b.routeId, state: b.state,
            ...(version === 1 ? { statePolicy: b.statePolicy, reset: b.reset } : {
              statePolicy: b.statePolicy?.kind,
              trigger: b.phaseTrigger ? ['before', 'after'].map(phase => triggerMeaning(c.phaseActions?.[b.phaseTrigger]?.[phase], version))
                : triggerMeaning(b.trigger, version),
            }) } } : {}),
          captures: c.capturePoints.filter(cp => cp.assertionIds.includes(a.id)) };
      })) };
  }
  return units;
}
// Only allow adding a type qualifier to an already keyed selector. Replacing an
// existing type, key, business label or scope can identify another node.
function allowKeyedRefinements(original, actual) {
  for (const [index, assertion] of actual.assertions.entries()) {
    const before = original.assertions[index]?.branch?.trigger?.flat() ?? [];
    const after = assertion.branch?.trigger?.flat() ?? [];
    for (const [step, action] of after.entries()) {
      action.values = action.values?.map((value, i) => {
        const prior = before[step]?.values?.[i];
        if (!prior?.key || value?.key !== prior.key || prior.type !== undefined || value.type === undefined) return value;
        const { type, ...selector } = value;
        return selector;
      });
    }
  }
}
export function verifySemanticBaseline(baseline, plan, omitted = new Set()) {
  requireValue([1, 2, 3].includes(baseline?.schemaVersion) && baseline.sha256 === semanticHash(baseline.units), '测试语义基线无效');
  const actual = semanticUnits(plan, baseline.schemaVersion);
  for (const key of Object.keys(baseline.units))
    requireValue(Object.hasOwn(actual,key) || omitted.has(key), `测试语义范围已变化：${key} 未获准排除`);
  for (const [key, unit] of Object.entries(actual)) {
    if (baseline.schemaVersion === 3 && Object.hasOwn(baseline.units, key)) allowKeyedRefinements(baseline.units[key], unit);
    if (!Object.hasOwn(baseline.units, key) || semanticHash(unit) !== semanticHash(baseline.units[key])) {
      const change = firstDifference(baseline.units[key], JSON.parse(JSON.stringify(unit)));
      throw new Error(`修改前测试语义已变化: ${key} ${JSON.stringify(change)}；定位修订沿用原基线。路线或业务判据确需重设计时，保留原 run 并返回第 5 步确认，禁止还原业务源码重封基线`);
    }
  }
  return baseline;
}
export async function collectBaselineSources(plan, bindings = plan.spec.smoke.bindings, { extract = false } = {}) {
  const locations = new Map(), files = new Map(), problems = [];
  async function source(binding, name, options = {}) {
    try {
      const { absolutePath: file } = await locations.get(binding.sourceId)({ path: name, ...options });
      if (!files.has(file)) {
        const bytes = await readFile(file);
        files.set(file, { path: file, sha256: sha256(bytes), lines: bytes.toString('utf8').replaceAll('\r\n', '\n').split('\n') });
      }
      return files.get(file);
    } catch (error) { throw new Error(`${binding.sourceId} ${name}: ${error.message}`, { cause: error }); }
  }

  for (const binding of bindings) {
    const input = plan.sources.find(s => s.sourceId === binding.sourceId);
    locations.set(binding.sourceId, await runtimeLocations(binding.projectPath, { taskFile: binding.taskFile, projectKey: binding.projectKey, source: input }));
    for (const row of input.rows.filter(r => r.selected))
      await source(binding, row.codeLocation, { location: row.codeLocation, rowId: row.rowId });
  }
  for (const route of plan.routeMap.routes) {
    const relevant = bindings.filter(b => route.rowRefs.some(ref => ref.sourceId === b.sourceId));
    function owner(sourceId) {
      const binding = sourceId ? relevant.find(b => b.sourceId === sourceId) : relevant[0];
      requireValue(binding && (sourceId || relevant.every(b => samePath(b.projectPath, binding.projectPath))),
        `${route.id}: 多工程白盒路径需要明确sourceId/pageSourceId`);
      return binding;
    }
    for (const evidence of route.sourceEvidence ?? []) {
      try {
        const file = await source(owner(evidence.sourceId), evidence.path);
        const { startLine, endLine } = evidence;
        const label = `${route.id}: ${evidence.path}:${startLine}-${endLine}`;
        requireValue(Number.isSafeInteger(startLine) && startLine > 0 && Number.isSafeInteger(endLine) &&
          endLine >= startLine && endLine <= file.lines.length, `${label} 源码范围无效`);
        const text = file.lines.slice(startLine - 1, endLine).join('\n');
        requireValue(!evidence.fileSha256 || evidence.fileSha256 === file.sha256, `${label} 白盒证据与原始源码不一致（文件哈希变化）`);
        if (extract && evidence.text === undefined) {
          evidence.text = text;
          evidence.fileSha256 = file.sha256;
        }
        requireValue(textValue(evidence.text) && text.includes(evidence.text.replaceAll('\r\n', '\n')),
          `${label} 白盒证据与原始源码不一致`);
      } catch (error) { problems.push(error.message); }
    }
    if (route.blockedReason) continue;
    try {
      if (route.targetPage) await source(owner(route.pageSourceId), route.targetPage, { page: true });
      for (const anchor of route.codeAnchors ?? []) {
        const binding = owner(anchor.sourceId);
        await source(binding, anchor.path, { location: `${anchor.path}:${anchor.line}`, rowId: anchor.rowId });
        for (const component of anchor.componentChain ?? []) {
          if (component && typeof component === 'object') await source(binding, component.path);
        }
      }
    } catch (error) { problems.push(`${route.id} ${error.message}`); }
  }
  requireValue(!problems.length, problems.join('\n'));
  return [...files.values()].map(({ path, sha256 }) => ({ path, sha256 }));
}

// Resolve the very same files that seal-spec checks, while the original sources are still available.
export async function beforeBuildInputs(directory, buildInputs) {
  requireValue(Array.isArray(buildInputs) && buildInputs.every(textValue), '--inputs 需要工程构建输入路径数组');
  const sources = await readJson(path.join(directory, 'sources.json'));
  const routeMap = await readJson(path.join(directory, 'route-map.json'));
  const bindings = routeMap.pageComparison?.bindings;
  requireValue(Array.isArray(bindings) && sources.length > 0 &&
    sources.every(source => bindings.some(b => b.sourceId === source.sourceId)), '请先逐来源完成 page-scope');
  await verifyPageScope({ sources, routeMap });
  await trackRouteDependencies(directory,routeMap.routes);
  const issues = routeIssues({ sources, routeMap });
  let files;
  try { files = await collectBaselineSources({ sources, routeMap }, bindings); }
  catch (error) { issues.errors.push(error.message); }
  requireCleanPlan(issues);
  const inputs = [...buildInputs, ...bindings.map(b => path.join(b.projectPath, 'build-profile.json5')), ...files.map(f => f.path)];
  const physical = await Promise.all(inputs.map(file => realpath(file)));
  return [...new Set(physical)];
}

export async function requireBeforeSources(root, before, sourceFiles) {
  const missing = [];
  for (const source of sourceFiles) {
    const input = before.inputs.find(item => samePath(item.path, source.path));
    if (!input?.snapshot || input.sha256 !== source.sha256 ||
        await fingerprint(await inside(root, input.snapshot)) !== source.sha256) missing.push(source.path);
  }
  requireValue(!missing.length, '原始before快照缺少相符证据文件：' + missing.join(', '));
}

async function bindBefore(plan, options, sourceFiles) {
  requireValue(plan.spec.smoke.mode === 'COMPARE' && options.beforeDirectory,
    '独立语义冻结需要 before 归档');
  const { before, file } = await beforeCaseDesign(options.beforeDirectory);
  const digest = await fingerprint(file);
  for (const binding of plan.spec.smoke.bindings) {
    const measured = binding.beforeVersion;
    if (measured) requireValue(measured.buildSha256 === before.buildBinding.sha256 &&
      measured.target === before.rawIdentity.target && measured.targetApi === before.rawIdentity.targetApi &&
      measured.compatible === before.rawIdentity.compatible &&
      semanticHash(measured.artifacts) === semanticHash(before.artifacts.map(a => a.sha256)),
      '实测版本绑定的原包已变化，请重新核对版本和批准范围');
  }
  const profiles = await Promise.all(plan.spec.smoke.bindings.map(async binding => {
    const file = await realpath(path.join(binding.projectPath, 'build-profile.json5'));
    return { path: file, sha256: await fingerprint(file) };
  }));
  await requireBeforeSources(options.beforeDirectory, before, [...sourceFiles, ...profiles]);
  if (!options.observationFile) return { before: { packageSha256: digest } };
  const receiptBytes = await readFile(options.observationFile), receipt = JSON.parse(receiptBytes);
  requireValue(receipt.status === 'OBSERVED' && receipt.acceptance === false && receipt.beforePackageSha256 === digest,
    '需要同一原始before的安装和页面观察回执');
  const observationDirectory = path.dirname(options.observationFile);
  const observedLayout = await readFile(await inside(observationDirectory, 'layout.json'));
  const screenshotHash = await fingerprint(await inside(observationDirectory, 'screen.jpeg'));
  requireValue(receipt.evidence?.['layout.json'] === sha256(observedLayout) && receipt.evidence?.['screen.jpeg'] === screenshotHash,
    '原包观察证据缺失或变化');
  for (const name of startupLayoutSamples) if (Object.hasOwn(receipt.evidence, name)) {
    requireValue(receipt.evidence[name] === await fingerprint(await inside(observationDirectory, name)), '原包观察证据缺失或变化: ' + name);
  }
  return { observedLayout, before: { packageSha256: digest, observationSha256: sha256(receiptBytes),
    device: receipt.device, evidence: receipt.evidence } };
}

export async function sealTestSpec(directory, options = {}) {
  const plan = await readDraftPlan(directory);
  const { sources, spec } = plan;
  requireValue(spec.smoke?.semanticBaselineRequired === true, '先登记新冒烟授权');
  const independent = options.beforeDirectory !== undefined || options.observationFile !== undefined;
  const dependencies = await trackRouteDependencies(directory,plan.routeMap.routes,options.removals);
  if (independent) requireCleanPlan(checkPreparedPlan(plan));
  else validatePlan(plan, { allowDraftPages: true });
  const observedAssertions = [], pendingChecks = [];
  let checkedTargetLayouts = 0, checkedBranches = 0;
  if (independent) {
    checkedBranches = await checkBranchTriggers(plan.cases.cases, options.python);
    for (const binding of spec.smoke.bindings) await checkOriginalComparison(binding);
    for (const c of plan.cases.cases) {
      const file = await inside(directory, path.join('scripts', c.id + '.json'));
      let program;
      try { program = await readJson(file); } catch (error) {
        if (error.code === 'ENOENT') { pendingChecks.push({ caseId: c.id, reason: '尚未登记操作清单' }); continue; }
        throw error;
      }
      const observed = assertionInputs(c, program, { verifyProvenance: true });
      observedAssertions.push(...observed);
      for (const branch of c.branches ?? []) {
        const steps = program.branches?.find(entry => entry.id === branch.id)?.verify_preconditions;
        if (!steps?.some(step => step.op === 'data_ready')) pendingChecks.push({ caseId: c.id, branchId: branch.id, reason: '尚未登记初值核对步骤' });
      }
      const reviewed = new Set(observed.map(item => item.assertionId));
      for (const item of c.assertions) if (item.kind === 'functional' && !reviewed.has(item.id))
        pendingChecks.push({ caseId: c.id, branchId: item.branchId, assertionId: item.id, reason: '尚未登记功能观测与断言步骤' });
    }
    checkedTargetLayouts = await checkTargetLayouts(directory, options.python, undefined, plan.cases);
    if (!checkedTargetLayouts && plan.cases.cases.length) pendingChecks.push({
      reason: options.observationFile ? '尚未登记导航、触发或断言的对应执行布局' : '尚未登记用于定位预查的对应布局',
    });
    const points = new Set();
    for (const c of plan.cases.cases) for (const branch of c.branches) {
      const key = JSON.stringify([branch.routeId, branch.pointId]);
      requireValue(!points.has(key), `${c.id}/${branch.pointId}重复执行同一场景，请合并功能和页面采证`);
      points.add(key);
    }
  }
  const omitted = await verifySmokeScope(plan); await verifyPageScope(plan);
  requireValue(!omitted.size || options.checkOnly, '执行子集须沿用原语义基线，不能重新封存');
  const documents = [], approvals = [];
  if (spec.allowedChanges?.length) for (const binding of spec.smoke.bindings) approvals.push(await taskPageBinding(sources.find(s => s.sourceId === binding.sourceId), binding));
  for (const change of spec.allowedChanges ?? []) for (const field of ['specSource', 'officialSource']) {
    const source = change[field], file = await realpath(source.path), bytes = await readFile(file);
    requireValue(sha256(bytes) === source.sha256, '允许差异依据内容哈希不一致');
    if (field === 'specSource') for (const ref of change.rowRefs) {
      const approval = approvals.find(b => b.sourceId === ref.sourceId)?.approvedRows.find(r => r.rowId === ref.rowId);
      requireValue(approval && approval.approvalId === change.approvalId && approval.specSha256 === source.sha256, '允许差异未绑定当前获批spec');
    }
    documents.push({ changeId: change.id, field, path: file, sha256: source.sha256, contentBase64: bytes.toString('base64') });
  }
  const sourceFiles = await collectBaselineSources(plan);
  const profiles = await Promise.all(spec.smoke.bindings.map(b => realpath(path.join(b.projectPath, 'build-profile.json5'))));
  const requiredBuildInputs = [...new Set([...profiles, ...sourceFiles.map(f => f.path)])];
  const { before, observedLayout } = independent ? await bindBefore(plan, options, sourceFiles) : {};
  let startupLayoutChecks;
  if (observedLayout) {
    startupLayoutChecks = await checkObservedStartup(JSON.parse(observedLayout), plan.cases.cases, options.python);
    for (const { status, ...item } of startupLayoutChecks) if (status === 'PENDING') pendingChecks.push(item);
  }
  const schemaVersion = before ? 3 : 1;
  const units = semanticUnits(plan, schemaVersion), baseline = { schemaVersion, dependencies, ...(before ? { before } : {}), createdAt: new Date().toISOString(), units,
    sha256: semanticHash(units), documents, sourceFiles, requiredBuildInputs };
  const file = path.join(directory, 'semantic-baseline.json');
  if (!options.checkOnly) {
    await writeJson(file, baseline, true);
    await recordImplementationBaseline(plan,file);
  } // new directory for an explicitly redesigned baseline; never rewrite an old one
  return { ...(options.checkOnly ? { checkOnly: true, acceptance: false } : { file }),
    dependencies, sha256: baseline.sha256, rows: Object.keys(units).length, requiredBuildInputs,
    ...(independent ? { coverage: planCoverage(plan), checkedBranches, checkedScriptAssertions: observedAssertions.length, checkedTargetLayouts, pendingChecks } : {}),
    ...(startupLayoutChecks ? { startupLayoutChecks } : {}) };
}
export function validateAllowedChange(check, plan, assertions, rowRefs) {
  if (!plan.spec.smoke?.semanticBaselineRequired) return;
  const ids = check.allowedDifferenceIds, allowed = new Set(assertions.flatMap(a => a.allowedDifferenceIds ?? []));
  requireValue(Array.isArray(ids) && ids.length > 0 && new Set(ids).size === ids.length && ids.every(id => allowed.has(id)), '预期差异没有引用本分支冻结的允许变化编号');
  const definitions = ids.map(id => plan.spec.allowedChanges?.find(d => d.id === id));
  requireValue(definitions.every(Boolean) && rowRefs.every(ref => definitions.some(d => d.rowRefs.some(r => rowKey(r) === rowKey(ref)))), '允许变化未覆盖本次判定的关联行');
}
