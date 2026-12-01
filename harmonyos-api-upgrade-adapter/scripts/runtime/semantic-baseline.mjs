import { checkTargetLayouts } from './check-scripts.mjs';
import { assertionInputs } from './assertion-inputs.mjs';
import { beforeCaseDesign } from './before-case-design.mjs';
import { firstDifference } from './plan-difference.mjs';
import { readFile, realpath } from 'node:fs/promises';
import { readDraftPlan } from './page-cases.mjs';
import { runtimeLocations } from './source-location.mjs';
import path from 'node:path';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { portablePath, relativePathInside, samePath } from '../shared/platform/paths.mjs';
import { fingerprint, inside, readJson, writeJson } from './io.mjs';
import { requireValue, rowKey, validatePlan } from './contracts.mjs';
import { verifySmokeScope } from './smoke-scope.mjs';
import { verifyPageScope, taskPageBinding } from './page-scope.mjs';

// Canonical objects, ordered arrays: field order is not a semantic change; branch order is.
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
export const semanticHash = value => sha256(JSON.stringify(canonical(value)));
const withoutRefs = ({ rowRefs, ...value }) => value;
function triggerMeaning(actions) {
  return actions?.map(({ op, args = [] }) => {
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
          ...(b ? { branch: { id: b.id, pointId: b.pointId, routeId: b.routeId, state: b.state,
            ...(version === 1 ? { statePolicy: b.statePolicy, reset: b.reset } : {
              statePolicy: b.statePolicy?.kind,
              trigger: b.phaseTrigger ? ['before', 'after'].map(phase => triggerMeaning(c.phaseActions?.[b.phaseTrigger]?.[phase]))
                : triggerMeaning(b.trigger),
            }) } } : {}),
          captures: c.capturePoints.filter(cp => cp.assertionIds.includes(a.id)) };
      })) };
  }
  return units;
}
export function verifySemanticBaseline(baseline, plan) {
  requireValue([1, 2].includes(baseline?.schemaVersion) && baseline.sha256 === semanticHash(baseline.units), '测试语义基线无效');
  const actual = semanticUnits(plan, baseline.schemaVersion), subset = plan.spec.smoke?.bindings.every(b => b.regressionSubset === true);
  requireValue(subset || Object.keys(actual).length === Object.keys(baseline.units).length, '测试语义范围已变化，需重新设计并保留变更记录');
  for (const [key, unit] of Object.entries(actual)) {
    if (!Object.hasOwn(baseline.units, key) || semanticHash(unit) !== semanticHash(baseline.units[key])) {
      const change = firstDifference(baseline.units[key], JSON.parse(JSON.stringify(unit)));
      throw new Error(`修改前测试语义已变化: ${key} ${JSON.stringify(change)}；不能依据after表现改写预期`);
    }
  }
  return baseline;
}
export async function collectBaselineSources(plan) {
  const locations = new Map(), files = new Map();
  const bindings = plan.spec.smoke.bindings;
  async function source(binding, name, location) {
    const root = await realpath(binding.projectPath);
    const candidate = location ? locations.get(binding.sourceId)(location).absolutePath
      : path.resolve(root, portablePath(name));
    try {
      requireValue(location || !path.win32.isAbsolute(name), '需要工程相对路径');
      const file = await realpath(candidate);
      requireValue(relativePathInside(root, file) !== null, '源码路径越出工程目录');
      if (!files.has(file)) {
        const bytes = await readFile(file);
        files.set(file, { path: file, sha256: sha256(bytes), text: bytes.toString('utf8') });
      }
      return files.get(file);
    } catch (error) { throw new Error(`${binding.sourceId} ${name}: ${error.message}`, { cause: error }); }
  }

  for (const binding of bindings) {
    locations.set(binding.sourceId, await runtimeLocations(binding.projectPath));
    const input = plan.sources.find(s => s.sourceId === binding.sourceId);
    for (const row of input.rows.filter(r => r.selected)) await source(binding, row.codeLocation, row.codeLocation);
  }
  for (const route of plan.routeMap.routes) {
    const relevant = bindings.filter(b => route.rowRefs.some(ref => ref.sourceId === b.sourceId));
    function owner(sourceId) {
      const binding = sourceId ? relevant.find(b => b.sourceId === sourceId) : relevant[0];
      requireValue(binding && (sourceId || relevant.every(b => samePath(b.projectPath, binding.projectPath))),
        `${route.id}: 多工程白盒路径需要明确sourceId/pageSourceId`);
      return binding;
    }
    for (const evidence of route.sourceEvidence) {
      const file = await source(owner(evidence.sourceId), evidence.path);
      const lines = file.text.replaceAll('\r\n', '\n').split('\n');
      const text = lines.slice(evidence.startLine - 1, evidence.endLine).join('\n');
      requireValue(evidence.endLine <= lines.length && text.includes(evidence.text.replaceAll('\r\n', '\n')) &&
        (!evidence.fileSha256 || evidence.fileSha256 === file.sha256),
      `${route.id}: ${evidence.path}:${evidence.startLine}-${evidence.endLine} 白盒证据与原始源码不一致`);
    }
    if (route.blockedReason) continue;
    if (route.targetPage) await source(owner(route.pageSourceId), route.targetPage);
    for (const anchor of route.codeAnchors ?? []) {
      const binding = owner(anchor.sourceId);
      await source(binding, anchor.path, `${anchor.path}:${anchor.line}`);
      for (const component of anchor.componentChain) {
        if (component && typeof component === 'object') await source(binding, component.path);
      }
    }
  }
  return [...files.values()].map(({ path, sha256 }) => ({ path, sha256 }));
}

async function bindBefore(plan, options, sourceFiles) {
  requireValue(plan.spec.smoke.mode === 'COMPARE' && options.beforeDirectory,
    '独立语义冻结需要 before 归档');
  const { before, file } = await beforeCaseDesign(options.beforeDirectory);
  const digest = await fingerprint(file);
  const missing = [];
  for (const source of sourceFiles) {
    const input = before.inputs.find(item => samePath(item.path, source.path));
    if (!input?.snapshot || input.sha256 !== source.sha256 ||
        await fingerprint(await inside(options.beforeDirectory, input.snapshot)) !== source.sha256) missing.push(source.path);
  }
  requireValue(!missing.length, '原始before快照缺少相符证据文件：' + missing.join(', '));
  if (!options.observationFile) return { packageSha256: digest };
  const receipt = await readJson(options.observationFile);
  requireValue(receipt.status === 'OBSERVED' && receipt.acceptance === false && receipt.beforePackageSha256 === digest,
    '需要同一原始before的安装和页面观察回执');
  for (const name of ['layout.json', 'screen.jpeg']) {
    const file = await inside(path.dirname(options.observationFile), name);
    requireValue(receipt.evidence?.[name] === await fingerprint(file), '原包观察证据缺失或变化');
  }
  return { packageSha256: digest, observationSha256: await fingerprint(options.observationFile),
    device: receipt.device, evidence: receipt.evidence };
}

export async function sealTestSpec(directory, options = {}) {
  const plan = await readDraftPlan(directory);
  const { sources, spec } = plan;
  requireValue(spec.smoke?.semanticBaselineRequired === true, '先登记新冒烟授权');
  const independent = options.beforeDirectory !== undefined || options.observationFile !== undefined;
  validatePlan(plan, { allowDraftPages: !independent });
  const observedAssertions = [];
  let checkedTargetLayouts = 0;
  if (independent) {
    for (const c of plan.cases.cases) {
      const file = await inside(directory, path.join('scripts', c.id + '.json'));
      let program;
      try { program = await readJson(file); } catch (error) {
        if (error.code === 'ENOENT') continue;
        throw error;
      }
      observedAssertions.push(...assertionInputs(c, program));
    }
    checkedTargetLayouts = await checkTargetLayouts(directory, options.python, undefined, plan.cases);
    const points = new Set();
    for (const c of plan.cases.cases) for (const branch of c.branches) {
      const key = JSON.stringify([branch.routeId, branch.pointId]);
      requireValue(!points.has(key), `${c.id}/${branch.pointId}重复执行同一场景，请合并功能和页面采证`);
      points.add(key);
    }
  }
  await verifySmokeScope(plan); await verifyPageScope(plan);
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
  const before = independent ? await bindBefore(plan, options, sourceFiles) : undefined;
  const schemaVersion = before ? 2 : 1;
  const units = semanticUnits(plan, schemaVersion), baseline = { schemaVersion, ...(before ? { before } : {}), createdAt: new Date().toISOString(), units,
    sha256: semanticHash(units), documents, sourceFiles, requiredBuildInputs };
  const file = path.join(directory, 'semantic-baseline.json');
  await writeJson(file, baseline, true); // new directory for an explicitly redesigned baseline; never rewrite an old one
  return { file, sha256: baseline.sha256, rows: Object.keys(units).length, requiredBuildInputs,
    ...(independent ? { checkedScriptAssertions: observedAssertions.length, checkedTargetLayouts } : {}) };
}
export function validateAllowedChange(check, plan, assertions, rowRefs) {
  if (!plan.spec.smoke?.semanticBaselineRequired) return;
  const ids = check.allowedDifferenceIds, allowed = new Set(assertions.flatMap(a => a.allowedDifferenceIds ?? []));
  requireValue(Array.isArray(ids) && ids.length > 0 && new Set(ids).size === ids.length && ids.every(id => allowed.has(id)), '预期差异没有引用本分支冻结的允许变化编号');
  const definitions = ids.map(id => plan.spec.allowedChanges?.find(d => d.id === id));
  requireValue(definitions.every(Boolean) && rowRefs.every(ref => definitions.some(d => d.rowRefs.some(r => rowKey(r) === rowKey(ref)))), '允许变化未覆盖本次判定的关联行');
}
