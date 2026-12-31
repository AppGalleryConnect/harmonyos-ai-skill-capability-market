import { readFile } from 'node:fs/promises';
import { beforeCaseDesign } from './before-case-design.mjs';
import path from 'node:path';
import { readJson } from './io.mjs';
import { rowKey, requireValue, identifier, validatePlan } from './contracts.mjs';
import { atomicWrite, sha256 } from '../shared/io/fs-utils.mjs';
import { pageGroups } from './page-model.mjs';
import { requireCleanPlan, routeIssues } from './plan-issues.mjs';

// Expand editable route references when preparing a plan. Frozen plans keep the full steps.
export function resolveNavigation(cases, routeMap) {
  const resolved = structuredClone(cases);
  const problems = [];
  const routes = new Map(routeMap.routes.map(route => [route.id, route]));
  for (const c of resolved.cases) for (const branch of c.branches ?? []) {
    const steps = routes.get(branch.routeId)?.steps;
    for (const [index, entry] of (branch.navigation ?? []).entries()) {
      if (!Object.hasOwn(entry, 'routeStep')) continue;
      const { routeStep, ...anchors } = entry;
      if (!steps?.[index] || routeStep !== `S${index + 1}` ||
        Object.keys(anchors).some(key => !['expectAnchor', 'phaseAnchor', 'phaseLocator'].includes(key))) {
        problems.push(`${c.id}/${branch.id}/S${index + 1}: 路线引用需按序并仅补充执行锚点`);
        continue;
      }
      branch.navigation[index] = { ...steps[index], id: routeStep, ...anchors };
    }
  }
  requireValue(!problems.length, problems.join('\n'));
  return resolved;
}

export async function readDraftPlan(directory) {
  const [sources, routeMap, spec, cases] = await Promise.all(
    ['sources', 'route-map', 'test-spec', 'test-cases'].map(name => readJson(path.join(directory, name + '.json'))));
  return { schemaVersion: 1, sources, routeMap, spec, cases: resolveNavigation(cases, routeMap) };
}

export function generatePageCases(routeMap, spec, existing = [], options = {}) {
  const newComparison = spec.smoke?.mode === 'COMPARE' && spec.smoke.bindings?.some(b => b.testContract >= 3);
  const shared = options.shared ?? newComparison;
  const cases = [...existing], ids = new Set(cases.map(item => item.id.toLowerCase()));
  const problems = [];
  for (const group of pageGroups(routeMap.routes)) {
    for (const route of group.routes) requireValue(route.targetPage && !route.blockedReason && route.steps.length, `页面对比路线 ${route.id} 缺少已核实页面或可执行导航`);
    const routeIds = group.routes.map(route => route.id), primary = group.routes[0];
    const points = spec.points.filter(point => group.routes.some(route => route.id === point.routeId &&
      point.rowRefs.some(ref => route.pageCompareRowRefs.some(allowed => rowKey(ref) === rowKey(allowed)))));
    const covered = new Set(points.flatMap(point => point.rowRefs.map(rowKey)));
    const missing = group.rowRefs.filter(ref => !covered.has(rowKey(ref)));
    if (missing.length) {
      problems.push(`页面 ${group.targetPage} 没有对应测试点的行：${missing.map(rowKey).join(', ')}`);
      continue;
    }
    const id = `page_${sha256(group.targetPage).slice(0, 16)}`; identifier(id);
    requireValue(!ids.has(id.toLowerCase()), `页面用例标识冲突: ${id}`); ids.add(id.toLowerCase());
    const assertions = [], capturePoints = [], steps = [], branches = [];
    for (const [index, point] of points.entries()) {
      if (newComparison) {
        const duplicate = existing.find(c => c.branches?.some(b => b.routeId === point.routeId && b.pointId === point.id));
        requireValue(!duplicate, `${point.id} 已在 ${duplicate?.id} 设计同一路线分支；将功能预期写入 functionalExpectation 并保留一份共享分支`);
      }
      const route = group.routes.find(route => route.id === point.routeId), assertionId = `PAGE_V${index + 1}`, branchId = `B${index + 1}`;
      const rowRefs = point.rowRefs.filter(ref => route.pageCompareRowRefs.some(allowed => rowKey(ref) === rowKey(allowed)));
      branches.push({ id: branchId, pointId: point.id, routeId: route.id, state: point.initialState ?? {},
        ...(point.initialState ? { statePolicy: { kind: 'STATEFUL', reason: '逐项复位并核对测试点 initialState' } } : {}),
        reset: '填写本分支实际复位方法及观测',
        navigation: route.steps.map((step, i) => ({ ...step, id: `S${i + 1}`, ...(step.expectAnchor || step.phaseAnchor ? {} : { expectAnchor: { text: '填写本步完成后的唯一页面锚点' } }) })) });
      assertions.push({ id: assertionId, branchId, pointId: point.id, rowRefs, kind: 'visual',
        beforeExpected: { source: point.expectationSource, phase: 'before', trigger: point.trigger },
        afterExpected: { source: point.expectationSource, phase: 'after', trigger: point.trigger },
        ...(point.allowedDifferenceIds ? { allowedDifferenceIds: point.allowedDifferenceIds } : {}),
        ...(point.allowedDifferences ? { allowedDifferences: point.allowedDifferences } : {}) });
      const functionalId = `FUNCTION_${index + 1}`;
      if (shared && point.functionalExpectation) {
        const expected = point.functionalExpectation;
        requireValue(Object.hasOwn(expected, 'before') && Object.hasOwn(expected, 'after'), `${point.id}缺少两阶段功能预期`);
        assertions.push({ id: functionalId, branchId, pointId: point.id, rowRefs: point.rowRefs, kind: 'functional',
          beforeExpected: expected.before, afterExpected: expected.after,
          ...(point.allowedDifferenceIds ? { allowedDifferenceIds: point.allowedDifferenceIds } : {}) });
      }
      const staticTarget = point.captureMode === 'static';
      if (staticTarget) Object.assign(branches.at(-1), { captureMode: 'static', trigger: [{ op: 'wait', args: [0] }] });
      const target = `target_${index + 1}`;
      steps.push({ action: 'reset-branch', pointId: point.id, instruction: '复位并实际核对该分支所需数据，再按本路线重新导航。' },
        ...route.steps.map(step => ({ ...step, routeId: route.id })),
        { action: 'trigger-row-branch', rowRefs, pointId: point.id, instruction: point.trigger },
        { action: 'capture-page', captureId: target, pointId: point.id, region: 'target', instruction: '分支触发后立即采证，确保目标区域完整入镜。' });
      capturePoints.push({ id: target, branchId, assertionIds: shared && point.functionalExpectation ? [assertionId, functionalId] : [assertionId], region: 'target', pointId: point.id });
    }
    cases.push({ id, type: 'page', ...(shared ? { combined: true } : {}), pageJudgmentVersion: 2, draft: true, routeId: primary.id, routeIds,
      preconditions: { startAnchor: { text: '填写实际起始页唯一锚点' }, state: {},
        data: '填写各分支所需数据与实际读取方法。', reset: '填写各分支复位动作及实际验证方法。' },
      steps, branches, assertions, capturePoints });
  }
  requireValue(!problems.length, problems.join('\n'));
  return { schemaVersion: 1, cases };
}

export async function writePageCases(directory, options) {
  const [routeMap, spec, sources] = await Promise.all(['route-map.json', 'test-spec.json', 'sources.json'].map(name => readJson(path.join(directory, name))));
  if (spec.smoke?.mode === 'COMPARE' || routeMap.pageComparison?.mode === 'COMPARE') {
    await beforeCaseDesign(options?.beforeDirectory ?? path.join(directory, 'packages'));
  }
  const casesFile = path.join(directory, 'test-cases.json');
  requireCleanPlan(routeIssues({ sources, routeMap, spec }));
  let original = null;
  try { original = await readFile(casesFile, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const generated = generatePageCases(routeMap, spec, original === null ? [] : JSON.parse(original).cases, options);
  validatePlan({ schemaVersion: 1, sources, routeMap, spec, cases: resolveNavigation(generated, routeMap) }, { allowDraftPages: true, generatingPages: true });
  let current = null;
  try { current = await readFile(casesFile, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  requireValue(current === original, 'test-cases.json 在生成期间被修改，请重试');
  const existingIds = new Set(original ? JSON.parse(original).cases.map(c => c.id) : []);
  for (const c of generated.cases.filter(c => !existingIds.has(c.id))) {
    for (const branch of c.branches) branch.navigation = branch.navigation.map(({ id, expectAnchor }) => expectAnchor ? { routeStep: id, expectAnchor } : { routeStep: id });
  }
  await atomicWrite(casesFile, JSON.stringify(generated, null, 2) + '\n');
  return generated.cases.filter(item => item.type === 'page').map(item => item.id);
}
