import { isDeepStrictEqual } from 'node:util';
import { rowKey, textValue, validateNavigationStep, validatePlan } from './contracts.mjs';
import { pageReasonCodes } from './page-model.mjs';
import { comparableCodeLocation, parseCodeLocation } from '../shared/platform/paths.mjs';

// Independent, actionable diagnostics. validatePlan remains the authority for a complete plan.
export function routeIssues({ sources, routeMap, spec }) {
  const errors = [], warnings = [];
  const selected = new Map();
  for (const source of sources) for (const row of source.rows.filter(row => row.selected)) {
    selected.set(rowKey({ sourceId: source.sourceId, rowId: row.rowId }), row);
  }
  const scope = routeMap.pageComparison;
  const approved = new Set();
  for (const binding of scope?.bindings ?? []) for (const { rowId } of binding.approvedRows) {
    approved.add(rowKey({ sourceId: binding.sourceId, rowId }));
  }
  const routes = new Map(), covered = new Set(), gaps = new Set();
  for (const route of routeMap.routes) {
    const { id, steps, blockedReason } = route;
    if (routes.has(id)) errors.push(`路线重复 ${id}`);
    routes.set(id, route);
    const refs = new Set();
    for (const ref of route.rowRefs) {
      const key = rowKey(ref);
      if (!selected.has(key) || refs.has(key)) errors.push(`${id} 路线行未选中或重复 ${key}`);
      refs.add(key);
    }
    if (!route.sourceEvidence?.length) errors.push(`${id} 缺少白盒源码证据`);
    if (route.pageCompareRowRefs?.length && !textValue(route.targetPage)) errors.push(`${id} 缺少目标页面`);
    if (blockedReason && (steps?.length || route.pageCompareRowRefs?.length))
      errors.push(`${id} 阻断路线应保留定义、清空 steps 并移除 pageCompareRowRefs`);
    if (!blockedReason && steps?.[0]?.action !== 'launch') errors.push(`${id} 缺少 launch 或 blockedReason`);
    for (const [i, step] of (steps ?? []).entries()) {
      const label = `${id}/S${i + 1}`;
      if (!['launch', 'tap', 'input', 'swipe', 'back', 'wait'].includes(step.action)) errors.push(`${label} 未知导航动作 ${step.action}`);
      if (route.pageCompareRowRefs?.length && !textValue(step.desc)) errors.push(`${label} 导航缺少 desc`);
      if (step.locator?.type !== 'Image' || !['tap', 'input'].includes(step.action)) continue;
      if (step.locator.contains?.text && !step.locator.text) {
        errors.push(`${label} Image.contains.text 无法定位同级标题，请用 scope 定位共同容器，再定位图片`);
      } else if (!step.scope && Object.keys(step.locator).length === 1) {
        warnings.push(`${label} 仅按 Image 全页定位，需从目标布局核实唯一性或补充 scope/key`);
      }
    }
    for (const ref of route.pageCompareRowRefs ?? []) {
      const key = rowKey(ref), row = selected.get(key);
      covered.add(key);
      if (!refs.has(key)) errors.push(`${id} 页面行不属于路线 ${key}`);
      if (!approved.has(key) || !row) errors.push(`${id} 页面行未获批或未选中 ${key}`);
      const anchor = route.codeAnchors?.find(item => rowKey(item) === key);
      if (!anchor?.componentChain?.length) errors.push(`${id} 页面行缺少完整代码锚点/组件链 ${key}`);
      if (anchor && row) {
        const location = parseCodeLocation(row.codeLocation);
        if (anchor.line !== location.line || comparableCodeLocation(anchor.path) !== comparableCodeLocation(location.file))
          errors.push(`${id} 代码锚点与原CSV调用位置不一致 ${key} 应为 ${row.codeLocation}`);
      }
    }
  }
  for (const gap of scope?.gaps ?? []) {
    if (!textValue(gap.reason) || !pageReasonCodes.includes(gap.reasonCode))
      errors.push(`页面缺口缺少分类原因 ${gap.reasonCode}：${gap.rowRefs.map(rowKey).join(', ')}`);
    for (const ref of gap.rowRefs) {
      const key = rowKey(ref);
      if (!approved.has(key) || covered.has(key) || gaps.has(key)) errors.push(`页面缺口未获批、重复或与页面覆盖冲突 ${key}`);
      gaps.add(key);
    }
  }
  for (const key of approved) if (!covered.has(key) && !gaps.has(key)) errors.push(`获批页面行缺少目标页或具名缺口 ${key}`);
  for (const point of spec?.points ?? []) {
    const route = routes.get(point.routeId);
    if (!route) errors.push(`${point.id} 缺少路由 ${point.routeId}`);
    else for (const ref of point.rowRefs) {
      if (!route.rowRefs.some(row => rowKey(row) === rowKey(ref))) errors.push(`${point.id} 路线未关联 ${rowKey(ref)}`);
    }
  }
  const classified = new Map();
  for (const group of spec?.classifications ?? []) for (const ref of group.rowRefs) {
    const key = rowKey(ref);
    if (classified.has(key) || !selected.has(key)) errors.push(`分类重复或未选中 ${key}`);
    classified.set(key, group.category);
  }
  for (const binding of spec?.smoke?.bindings ?? []) for (const row of binding.assessments) {
    const key = rowKey({ sourceId: binding.sourceId, rowId: row.rowId });
    if (classified.get(key) !== row.category) errors.push(`冒烟选择与授权/分类不一致 ${key} 应为 ${row.category}`);
  }
  return { errors, warnings };
}

export function caseIssues(plan) {
  const errors = [];
  const points = new Map(plan.spec.points.map(point => [point.id, point]));
  const routes = new Map(plan.routeMap.routes.map(route => [route.id, route]));
  for (const c of plan.cases.cases) {
    if (c.draft) {
      errors.push(`${c.id} 页面用例仍是草稿，待补全 ${c.branches?.length ?? 0} 个分支的触发、状态、复位及锚点`);
      continue;
    }
    if (c.preconditions?.startAnchor?.text === '填写实际起始页唯一锚点' ||
      c.preconditions?.reset === '填写各分支复位动作及实际验证方法。' ||
      c.preconditions?.data === '填写各分支所需数据与实际读取方法。') errors.push(`${c.id} 仍有前置条件占位符`);
    for (const branch of c.branches ?? []) {
      const label = `${c.id}/${branch.id}`;
      const route = routes.get(branch.routeId);
      if (!route || route.blockedReason || points.get(branch.pointId)?.routeId !== branch.routeId)
        errors.push(`${label} 分支路线与测试点不一致或已阻断`);
      if (!branch.trigger?.length && !c.phaseActions?.[branch.phaseTrigger])
        errors.push(`${label} 分支缺少冻结触发动作`);
      if (!textValue(branch.reset) || branch.reset === '填写本分支实际复位方法及观测') errors.push(`${label} 缺少实际复位方法`);
      if (plan.spec.smoke?.semanticBaselineRequired && !branch.statePolicy?.reason) errors.push(`${label} 分支缺少状态策略及依据`);
      if (branch.navigation?.length !== route?.steps?.length) errors.push(`${label} 导航步数与路线不一致`);
      for (const [index, step] of (branch.navigation ?? []).entries()) {
        const location = `${label}/navigation.S${index + 1}`;
        const original = route?.steps?.[index];
        if (original && Object.keys(original).some(key => !isDeepStrictEqual(step[key], original[key])))
          errors.push(`${location} 分支导航未绑定冻结路线/页面锚点`);
        try { validateNavigationStep(c, step, location); } catch (error) { errors.push(error.message); }
        if (step.expectAnchor?.text === '填写本步完成后的唯一页面锚点') errors.push(`${location} 缺少实际页面锚点`);
      }
    }
    for (const a of c.assertions ?? []) {
      const expected = points.get(a.pointId)?.functionalExpectation;
      if (!expected || !c.combined || a.kind !== 'functional') continue;
      for (const phase of ['before', 'after']) if (!isDeepStrictEqual(a[phase + 'Expected'], expected[phase]))
        errors.push(`${c.id}/${a.branchId}/${a.id} 的 ${phase} 预期与测试点 ${a.pointId} 不一致`);
    }
  }
  return errors;
}

// Count each selected source row once, even when it appears on several pages.
export function planCoverage(plan) {
  const rows = new Map();
  for (const { sourceId, rows: sourceRows } of plan.sources) for (const { selected, rowId } of sourceRows) {
    if (selected) rows.set(rowKey({ sourceId, rowId }), { sourceId, rowId, assertions: 0, reasons: new Set() });
  }
  const risks = [];
  for (const c of plan.cases.cases) {
    for (const assertion of c.assertions) if (assertion.kind === 'functional')
      for (const ref of assertion.rowRefs) rows.get(rowKey(ref)).assertions++;
    for (const branch of c.branches ?? []) {
      const actions = branch.phaseTrigger ? Object.values(c.phaseActions?.[branch.phaseTrigger] ?? {}).flat() : branch.trigger ?? [];
      const operations = [...(branch.navigation ?? []).map(step => step.action), ...actions.map(step => step.op)];
      const checks = new Set();
      if (operations.some(op => ['scroll_to', 'swipe'].includes(op))) checks.add('核对滚动容器和目标可见性');
      if (operations.includes('input')) checks.add('核对输入后的键盘遮挡及输入保留');
      if (operations.includes('tap')) checks.add('核对转场后的窗口和唯一锚点');
      if (c.preconditions?.startupPopups?.length) checks.add('核对启动遮挡及关闭条件');
      if (checks.size) risks.push({ caseId: c.id, branchId: branch.id, checks: [...checks] });
    }
  }
  for (const gap of [...(plan.spec.gaps ?? []), ...(plan.routeMap.pageComparison?.gaps ?? [])])
    for (const ref of gap.rowRefs ?? []) rows.get(rowKey(ref))?.reasons.add(gap.reason || '缺少判据');
  const complete = [], partial = [], missing = [];
  for (const row of rows.values()) {
    if (row.assertions && !row.reasons.size) {
      complete.push({ sourceId: row.sourceId, rowId: row.rowId, assertions: row.assertions });
      continue;
    }
    if (!row.assertions && !row.reasons.size) row.reasons.add('无可执行功能断言');
    (row.assertions ? partial : missing).push({ ...row, reasons: [...row.reasons] });
  }
  return { functionalAssertionRows: rows.size - missing.length, gapOnlyRows: missing.length,
    selectedRows: rows.size, completePlanRows: complete.length, partialPlanRows: partial.length,
    complete, partial, missing, risks };
}

export function checkPreparedPlan(plan) {
  const issues = routeIssues(plan);
  issues.errors.push(...caseIssues(plan));
  try {
    issues.counts = validatePlan(plan);
    if (!issues.errors.length && plan.spec.requireFunctionalCoverage) issues.coverage = planCoverage(plan);
  }
  catch (error) { issues.errors.push(...error.message.split('\n')); }
  issues.errors = [...new Set(issues.errors)];
  return issues;
}

export function requireCleanPlan(issues) {
  if (issues.errors.length) throw new Error(issues.errors.join('\n'));
  return issues.counts;
}
