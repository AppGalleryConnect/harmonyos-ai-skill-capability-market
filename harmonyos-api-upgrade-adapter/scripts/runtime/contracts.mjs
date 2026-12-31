import { distinguishesHitRegions } from './hit-test.mjs';
import { isDeepStrictEqual } from 'node:util';
import { readScanInput } from '../shared/format/scan-input.mjs';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { pageGroups, pageIdentity, pageReasonCodes } from './page-model.mjs';
import { parseCodeLocation, comparableCodeLocation } from '../shared/platform/paths.mjs';

export const scenarioKey = ({ caseId, branchId }) => JSON.stringify([caseId, branchId]);
export const rowKey = ref => JSON.stringify([ref.sourceId, ref.rowId]);
export const requireValue = (condition, message) => { if (!condition) throw new Error(message); };
export const textValue = value => typeof value === 'string' && value.trim().length > 0;
export function stateProfile(testCase, branch) {
  const { startAnchor, startScope } = testCase.preconditions;
  return JSON.stringify([startAnchor, branch.statePolicy?.kind, branch.state, ...(startScope ? [startScope] : [])],
    (key, item) => item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
}
export function caseTimeoutMs(testCase) {
  const value = testCase.timeoutMs === undefined ? 120_000 : testCase.timeoutMs;
  requireValue(Number.isInteger(value) && value >= 1 && value <= 600_000, `${testCase.id} timeoutMs必须为1到600000的整数`);
  return value;
}
export function identifier(value) {
  requireValue(typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(value), `非法标识: ${value}`);
  requireValue(!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(value), `Windows保留设备名不能作为标识: ${value}`);
  return value;
}
function unique(items, label) {
  requireValue(Array.isArray(items), `${label} 必须为数组`);
  const result = new Map(), physicalNames = new Set();
  for (const item of items) {
    identifier(item.id); requireValue(!physicalNames.has(item.id.toLowerCase()), `${label} 重复/大小写冲突: ${item.id}`);
    physicalNames.add(item.id.toLowerCase()); result.set(item.id, item);
  }
  return result;
}
export function createSource(bytes, sourceId, selection, {encoding} = {}) {
  identifier(sourceId);
  requireValue(Buffer.isBuffer(bytes), '扫描输入必须为原始Buffer');
  requireValue(selection === 'all' || Array.isArray(selection), '必须明确测试选择: all 或 rowId数组');
  requireValue(encoding === undefined || ['utf-8','gb18030'].includes(encoding), 'runtime 来源必须使用确定的 utf-8/gb18030 编码');
  const csv = readScanInput(bytes, {encoding});
  requireValue(csv.headers.includes('Code Location') && new Set(csv.headers).size === csv.headers.length, '扫描表缺少Code Location或表头重复');
  const digest = sha256(bytes), selected = new Set(selection === 'all' ? [] : selection);
  requireValue(selection === 'all' || selected.size === selection.length, '测试选择中有重复行');
  const rows = csv.rows.map((cells, i) => ({ rowId: `${digest}:${i + 1}`, logicalRow: i + 1,
    codeLocation: cells['Code Location'], ruleId: cells['Rule ID'] ?? '', cells,
    selected: selection === 'all' || selected.has(`${digest}:${i + 1}`) }));
  for (const id of selected) requireValue(rows.some(r => r.rowId === id), `测试选择含未知行: ${id}`);
  return { sourceId, sha256: digest, csvBase64: bytes.toString('base64'), rows, ...(encoding===undefined?{}:{encoding:csv.encoding}) };
}
export function assertSourceMatches(source, raw) {
  requireValue(source.sha256 === raw.sha256 && (source.encoding ?? 'utf-8') === raw.encoding
    && JSON.stringify(source.rows.map(row=>row.cells)) === JSON.stringify(raw.rows), 'runtime 来源与任务原扫描字节或解码解释不一致');
}
const locatorKeys = new Set(['key', 'text', 'type', 'hint', 'contains']);
function validLocator(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every(key => locatorKeys.has(key)) &&
    (!keys.includes('contains') || (value.contains && typeof value.contains === 'object' &&
      !Array.isArray(value.contains) && Object.keys(value.contains).length > 0));
}

export function validateNavigationStep(testCase, step, location) {
  const locator = (literal, phase) => {
    if (step[phase]) {
      for (const stage of ['before', 'after']) requireValue(validLocator(testCase.phaseLocators?.[step[phase]]?.[stage]),
        `${location}.${phase}.${stage} 缺少有效定位对象`);
    } else requireValue(validLocator(step[literal]), `${location}.${literal} 缺少有效定位对象，仅支持 key/text/type/hint/contains`);
  };
  if (step.action === 'input') requireValue(typeof step.text === 'string',
    `${location}.text 缺少输入内容字符串，导航输入使用 text 和 locator 或 phaseLocator`);
  if (['tap', 'input'].includes(step.action)) locator('locator', 'phaseLocator');
  if (step.action === 'swipe') {
    requireValue(validLocator(step.container), `${location}.container 缺少有效滚动容器定位对象`);
    requireValue(['up', 'down', 'left', 'right'].includes(step.direction), `${location}.direction 需要 up/down/left/right`);
    if (step.distance !== undefined) requireValue(Number.isFinite(step.distance) && step.distance > 0 && step.distance <= 0.8,
      `${location}.distance 需要大于 0 且不超过 0.8`);
  }
  if (step.action === 'wait' && step.seconds !== undefined) requireValue(Number.isFinite(step.seconds) && step.seconds >= 0 && step.seconds <= 30,
    `${location}.seconds 需要 0 至 30 秒`);
  if (step.scope != null) requireValue(validLocator(step.scope), `${location}.scope 需要有效容器定位对象`);
  locator('expectAnchor', 'phaseAnchor');
}

export function validatePlan(plan, { allowDraftPages = false, generatingPages = false, checkPointBindings = true, checkNavigation = true } = {}) {
  requireValue(plan.schemaVersion === 1, '不支持的测试计划版本');
  requireValue(Array.isArray(plan.sources) && plan.sources.length > 0, '缺少CSV来源');
  const sourceIds = new Set(), selected = new Map();
  for (const s of plan.sources) {
    identifier(s.sourceId); requireValue(!sourceIds.has(s.sourceId), 'sourceId重复'); sourceIds.add(s.sourceId);
    const rebuilt = createSource(Buffer.from(s.csvBase64, 'base64'), s.sourceId, s.rows.filter(r => r.selected).map(r => r.rowId), {encoding:s.encoding});
    if (s.implementation) {
      const {taskFile,projectPath,projectKey}=s.implementation;
      const binding=plan.spec?.smoke?.bindings?.find(b=>b.sourceId===s.sourceId);
      requireValue(binding?.scope==='IMPLEMENTATION' && binding.taskFile===taskFile && binding.projectPath===projectPath &&
        (projectKey===undefined || binding.projectKey===projectKey),
        '任务来源缺少对应工程的实施修改行授权');
      rebuilt.implementation={taskFile,projectPath,...(projectKey ? {projectKey} : {})};
    }
    requireValue(JSON.stringify(rebuilt) === JSON.stringify(s), `来源被修改: ${s.sourceId}`);
    for (const row of s.rows.filter(r => r.selected)) selected.set(rowKey({ sourceId: s.sourceId, rowId: row.rowId }), row);
  }
  function refs(items, label, allowed = selected) {
    requireValue(Array.isArray(items) && items.length > 0, `${label} 缺少逐行来源`);
    const keys = items.map(rowKey);
    requireValue(new Set(keys).size === keys.length && keys.every(k => allowed.has(k)), `${label} 含重复/未知/未选行`);
    return new Map(keys.map(k => [k, true]));
  }
  for (const name of ['routeMap', 'spec', 'cases']) requireValue(plan[name]?.schemaVersion === 1, `${name}版本缺失`);
  const routes = unique(plan.routeMap.routes, '路由'), points = unique(plan.spec.points, '测试点');
  const cases = unique(plan.cases.cases, '用例');
  if (plan.spec.smoke) {
    const smoke = plan.spec.smoke;
    requireValue(smoke.schemaVersion === 1 && ['COMPARE', 'AFTER_ONLY'].includes(smoke.mode) &&
      plan.spec.requireFunctionalCoverage === true && Array.isArray(smoke.bindings), '冒烟范围契约无效');
    requireValue(smoke.bindings.length === plan.sources.length && new Set(smoke.bindings.map(b => b.sourceId)).size === plan.sources.length, '冒烟来源绑定不完整或重复');
    for (const source of plan.sources) {
      const binding = smoke.bindings.find(b => b.sourceId === source.sourceId);
      requireValue(binding && binding.sourceSha256 === source.sha256 && binding.mode === smoke.mode &&
        [binding.taskFile, binding.projectPath, binding.answer, binding.source].every(textValue) &&
        JSON.stringify(binding.rowIds) === JSON.stringify(source.rows.filter(r => r.selected).map(r => r.rowId)) &&
        Array.isArray(binding.assessments) && JSON.stringify(binding.assessments.map(row=>row.rowId))===JSON.stringify(binding.rowIds) &&
        binding.assessments.every(row=>(plan.spec.classifications ?? []).some(c=>c.category===row.category && c.rowRefs.some(ref=>ref.sourceId===source.sourceId && ref.rowId===row.rowId))), '冒烟选择与授权/分类不一致');
    }
    if (smoke.bindings.some(b => b.testContract >= 2)) requireValue(smoke.semanticBaselineRequired === true, '新授权不能移除修改前语义冻结要求');
    if (smoke.mode === 'COMPARE') requireValue(plan.routeMap.pageComparison, '新冒烟对比缺少页面范围；执行page-scope并登记页面或不适用说明');
  }
  for (const r of routes.values()) {
    refs(r.rowRefs, r.id);
    requireValue(Array.isArray(r.sourceEvidence) && r.sourceEvidence.length > 0, `${r.id} 缺少白盒源码证据`);
    for (const e of r.sourceEvidence) requireValue(textValue(e.path) && Number.isInteger(e.startLine) && e.startLine > 0 &&
      Number.isInteger(e.endLine) && e.endLine >= e.startLine && textValue(e.text), `${r.id} 源码范围/内容缺失`);
    requireValue(Array.isArray(r.steps), `${r.id}缺少步骤`);
    requireValue(r.blockedReason ? textValue(r.blockedReason) && !r.steps.length : r.steps.length > 0 && r.steps[0].action === 'launch', `${r.id}必须从launch开始或明确不可执行`);
    for (const step of r.steps) {
      requireValue(['launch', 'tap', 'input', 'swipe', 'back', 'wait'].includes(step.action), `${r.id} 未知导航动作`);
      if (step.desc !== undefined) requireValue(textValue(step.desc), `${r.id}导航步骤desc为空`);
      if (step.expectPage !== undefined) requireValue(textValue(step.expectPage), `${r.id}导航步骤expectPage为空`);
    }
    if (r.targetPage !== undefined) requireValue(textValue(r.targetPage), `${r.id} targetPage为空`);
    if (r.codeAnchors !== undefined) {
      requireValue(Array.isArray(r.codeAnchors), `${r.id} codeAnchors必须为数组`);
      for (const anchor of r.codeAnchors) requireValue(r.rowRefs.some(ref => rowKey(ref) === rowKey(anchor)) &&
        textValue(anchor.path) && Number.isInteger(anchor.line) && anchor.line > 0 && Array.isArray(anchor.componentChain), `${r.id}代码锚点无效`);
    }
    if (r.pageCompareRowRefs !== undefined) refs(r.pageCompareRowRefs, `${r.id}页面对比行`, new Map(r.rowRefs.map(ref => [rowKey(ref), true])));
    if (r.pageCompareRowRefs?.length) requireValue(textValue(r.targetPage) && !r.blockedReason, `${r.id}页面对比需要唯一目标页面和可执行路线`);
    if (r.pageCompareRowRefs?.length) {
      requireValue(r.steps.every(step => textValue(step.desc)), `${r.id}页面导航步骤缺少desc`);
      for (const ref of r.pageCompareRowRefs) {
        const anchor = r.codeAnchors?.find(anchor => rowKey(anchor) === rowKey(ref));
        requireValue(anchor && anchor.componentChain.length > 0 && anchor.componentChain.every(item => typeof item === 'string' ? textValue(item) :
          item && textValue(item.name) && textValue(item.path) && Number.isInteger(item.line) && item.line > 0), `${r.id}页面行缺少完整代码锚点/组件链`);
        const location = parseCodeLocation(selected.get(rowKey(ref)).codeLocation);
        requireValue(anchor.line === location.line && comparableCodeLocation(anchor.path) === comparableCodeLocation(location.file), `${r.id}代码锚点与原CSV调用位置不一致`);
      }
    }
  }
  if (plan.routeMap.unresolved !== undefined) requireValue(Array.isArray(plan.routeMap.unresolved) &&
    plan.routeMap.unresolved.every(item => {
      requireValue(textValue(item.reason), 'route-map unresolved缺少原因');
      refs(item.rowRefs, 'route-map unresolved');
      return true;
    }), 'route-map unresolved格式无效');
  const required = new Map(), planned = new Set(), gapped = new Set();
  const classified = new Set();
  for (const classification of plan.spec.classifications ?? []) {
    refs(classification.rowRefs, '分类');
    requireValue(['无需适配', '可选适配', '必须适配', '待分类', '范围外'].includes(classification.category), '测试分类非法');
    for (const ref of classification.rowRefs) { const key = rowKey(ref); requireValue(!classified.has(key), '测试分类重复'); classified.add(key); }
  }
  const scope = plan.routeMap.pageComparison, groups = pageGroups(plan.routeMap.routes);
  requireValue(!groups.length || scope, '页面对比需要page-scope导出的批准范围');
  if (scope) {
    requireValue(scope.schemaVersion === 1 && scope.mode === 'COMPARE' && Array.isArray(scope.bindings) && Array.isArray(scope.gaps), '页面范围契约无效');
    const bound = new Set(), eligible = new Map();
    for (const binding of scope.bindings) {
      const source = plan.sources.find(source => source.sourceId === binding.sourceId);
      requireValue(source && !bound.has(binding.sourceId) && binding.sourceSha256 === source.sha256 &&
        textValue(binding.taskFile) && textValue(binding.projectPath) && Array.isArray(binding.approvedRows) &&
        JSON.stringify(binding.selectedRowIds) === JSON.stringify(source.rows.filter(row => row.selected).map(row => row.rowId)) &&
        binding.basisSha256 === sha256(JSON.stringify(binding.approvedRows)), '页面批准来源/哈希无效');
      bound.add(binding.sourceId);
      for (const approval of binding.approvedRows) {
        const ref = { sourceId: binding.sourceId, rowId: approval.rowId }, key = rowKey(ref);
        refs([ref], '页面批准');
        const classification = (plan.spec.classifications ?? []).find(item => item.rowRefs.some(ref => rowKey(ref) === key));
        requireValue(!eligible.has(key) && ['可选适配', '必须适配'].includes(approval.category) && classification?.category === approval.category &&
          ['APPLY_APPROVED_CHANGE', 'ACCEPT_NEW_BEHAVIOR'].includes(approval.action) &&
          (approval.action !== 'ACCEPT_NEW_BEHAVIOR' || approval.category === '可选适配') &&
          [approval.approvalId, approval.assessmentSha256, approval.specSha256, approval.answer, approval.source].every(textValue), '页面批准分类/动作/来源无效');
        eligible.set(key, ref);
      }
    }
    requireValue(plan.sources.every(source => bound.has(source.sourceId)), '页面范围缺少CSV来源绑定');
    const covered = new Set();
    for (const group of groups) for (const ref of group.rowRefs) {
      requireValue(eligible.has(rowKey(ref)), '页面对比含未获批或无需适配行'); covered.add(rowKey(ref));
    }
    const gaps = new Set();
    for (const gap of scope.gaps) {
      refs(gap.rowRefs, '页面缺口', eligible);
      requireValue(textValue(gap.reason) && pageReasonCodes.includes(gap.reasonCode), '页面缺口缺少分类原因');
      for (const ref of gap.rowRefs) { requireValue(!gaps.has(rowKey(ref)) && !covered.has(rowKey(ref)), '页面缺口重复或与页面覆盖冲突'); gaps.add(rowKey(ref)); }
    }
    for (const key of eligible.keys()) requireValue(covered.has(key) || gaps.has(key), `获批页面行缺少目标页或具名缺口: ${key}`);
  }
  for (const p of points.values()) {
    refs(p.rowRefs, p.id); const r = routes.get(p.routeId);
    requireValue(r, `${p.id} 缺少路由 ${p.routeId}`); refs(p.rowRefs, p.id, new Map(r.rowRefs.map(r => [rowKey(r), true])));
    requireValue([p.trigger, p.observable, p.expectationSource].every(textValue), `${p.id}缺少触发条件、观测或预期来源`);
    if (checkPointBindings && r.pageCompareRowRefs?.length && p.rowRefs.length > 1) {
      const pageRows = new Set(r.pageCompareRowRefs.map(rowKey));
      const sheetSites = new Set();
      for (const ref of p.rowRefs.filter(ref => pageRows.has(rowKey(ref)))) {
        const row = selected.get(rowKey(ref));
        if (/^\s*bindSheet\s*\(/u.test(row.cells['Api Definition'] ?? '')) {
          sheetSites.add(JSON.stringify([ref.sourceId, comparableCodeLocation(row.codeLocation)]));
        }
      }
      requireValue(sheetSites.size <= 1, `${p.id} 关联了不同 bindSheet 调用位置，请为各弹层分别设置触发、测试点和采集点`);
    }
    for (const ref of p.rowRefs) required.set(JSON.stringify([p.id, rowKey(ref)]), true);
  }
  for (const gap of plan.spec.gaps ?? []) {
    refs(gap.rowRefs, '缺口'); requireValue(textValue(gap.reason), '缺口原因为空');
    if (gap.pointId) {
      const point = points.get(gap.pointId); requireValue(point, '缺口指向未知测试点');
      refs(gap.rowRefs, gap.pointId, new Map(point.rowRefs.map(r => [rowKey(r), true])));
      for (const r of gap.rowRefs) gapped.add(JSON.stringify([gap.pointId, rowKey(r)]));
    }
  }
  const changes = unique(plan.spec.allowedChanges ?? [], '允许变化');
  for (const change of changes.values()) {
    refs(change.rowRefs, change.id);
    requireValue(textValue(change.description) && textValue(change.approvalId) && ['specSource', 'officialSource'].every(field =>
      textValue(change[field]?.path) && /^[a-f0-9]{64}$/.test(change[field]?.sha256)), '允许变化缺少批准编号或依据哈希');
  }
  for (const c of cases.values()) {
    requireValue(routes.has(c.routeId) && !routes.get(c.routeId).blockedReason, `${c.id} 路由不可执行`);
    const pre = c.preconditions;
    requireValue(pre && pre.startAnchor && Object.hasOwn(pre, 'state') && [pre.data, pre.reset].every(textValue), `${c.id}前置数据/复位缺失`);
    if (pre.startScope !== undefined) requireValue(pre.startScope && typeof pre.startScope === 'object' &&
      !Array.isArray(pre.startScope) && Object.keys(pre.startScope).length > 0, `${c.id} preconditions.startScope 需要实际容器定位对象`);
    if (pre.deniedActions!==undefined)
      requireValue(Array.isArray(pre.deniedActions) && pre.deniedActions.every(a=>['agreement','login','permission'].includes(a)),
        c.id+' 前置动作限制无效');
    if (pre.loggedInAnchor!==undefined) requireValue(validLocator(pre.loggedInAnchor), c.id+' 登录状态锚点无效');
    for (const branch of [pre,...(c.branches ?? [])]) {
      if (branch.loginRequired!==undefined) requireValue(typeof branch.loginRequired==='boolean',c.id+' 登录前置条件无效');
      if (branch.retryAnchor!==undefined) requireValue(validLocator(branch.retryAnchor),c.id+' 复验锚点无效');
    }
    if (pre.startupPopups !== undefined) {
      requireValue(Array.isArray(pre.startupPopups) && pre.startupPopups.length >= 1 && pre.startupPopups.length <= 5 &&
        pre.startupPopups.every(item => item && Object.keys(item).length === 3 && validLocator(item.container) &&
          validLocator(item.button) && !isDeepStrictEqual(item.container, item.button)),
      `${c.id} preconditions.startupPopups 需要 1 至 5 个具名容器与关闭按钮`);
      unique(pre.startupPopups, `${c.id} startupPopups`);
    }
    requireValue(Array.isArray(c.steps) && c.steps.length > 0, `${c.id}缺少操作`);
    for (const field of ['phaseLocators', 'phaseActions']) if (c[field]) {
      for (const [name, declaration] of Object.entries(c[field])) {
        identifier(name);
        requireValue(textValue(declaration.source) && Object.hasOwn(declaration, 'before') && Object.hasOwn(declaration, 'after'), `${c.id}/${name}阶段差异必须预先声明两阶段和来源`);
      }
    }
    const assertions = unique(c.assertions, c.id + '断言'), captures = unique(c.capturePoints, c.id + '采集点');
    requireValue(assertions.size > 0, `${c.id}缺少断言`);
    if (c.type === 'page') {
      if (plan.spec.smoke?.semanticBaselineRequired) requireValue(c.pageJudgmentVersion === 2, '新页面用例必须逐分支判定');
      requireValue(allowDraftPages || c.draft !== true, `${c.id}页面用例仍是草稿；补全业务判据/定位/复位后移除draft`);
      requireValue(scope && Array.isArray(c.routeIds) && c.routeIds.includes(c.routeId) && new Set(c.routeIds).size === c.routeIds.length &&
        c.routeIds.every(id => routes.has(id) && routes.get(id).pageCompareRowRefs?.length && !routes.get(id).blockedReason && pageIdentity(routes.get(id).targetPage ?? '') === pageIdentity(routes.get(c.routeId).targetPage ?? '')) &&
        (c.combined === true || [...assertions.values()].every(a => a.kind === 'visual')), `${c.id}页面用例路线或断言无效`);
    }
    if (c.branches !== undefined) {
      const branches = unique(c.branches, c.id + '分支');
      requireValue(branches.size > 0, `${c.id}缺少分支`);
      for (const branch of branches.values()) {
        const point = points.get(branch.pointId), route = routes.get(branch.routeId);
        requireValue(point && route && point.routeId === route.id && (c.type === 'page' ? c.routeIds.includes(route.id) : c.routeId === route.id), `${c.id}分支路线与测试点不一致`);
        if (point.initialState !== undefined) {
          requireValue(point.initialState && typeof point.initialState === 'object' && !Array.isArray(point.initialState) &&
            Object.keys(point.initialState).length > 0 && branch.statePolicy?.kind === 'STATEFUL' &&
            isDeepStrictEqual(branch.state, point.initialState), `${c.id}/${branch.id} 按测试点 initialState 复位并实读初值`);
        }
        const pendingPolicy = generatingPages && allowDraftPages && c.type === 'page' && c.draft === true && branch.statePolicy === undefined;
        if (!pendingPolicy && (plan.spec.smoke?.semanticBaselineRequired || branch.statePolicy)) {
          const policy = branch.statePolicy;
          requireValue(policy && ['STATELESS', 'STATEFUL'].includes(policy.kind) && textValue(policy.reason), `${c.id}分支缺少状态策略及依据`);
          requireValue(policy.kind === 'STATELESS' ? Object.keys(branch.state ?? {}).length === 0 : Object.keys(branch.state ?? {}).length > 0, `${c.id}状态策略与状态项不一致`);
        }
        requireValue(branch.state && typeof branch.state === 'object' && !Array.isArray(branch.state) && textValue(branch.reset), `${c.id}分支复位缺失`);
        requireValue(allowDraftPages && c.draft === true || Array.isArray(branch.trigger) && branch.trigger.length > 0 ||
          textValue(branch.phaseTrigger) && c.phaseActions?.[branch.phaseTrigger], `${c.id}分支缺少冻结触发动作`);
        requireValue(!(branch.trigger && branch.phaseTrigger), `${c.id}分支触发声明有歧义`);
        const phaseAction = c.phaseActions?.[branch.phaseTrigger];
        for (const actions of [branch.trigger, phaseAction?.before, phaseAction?.after]) {
          if (!Array.isArray(actions)) continue;
          for (const action of actions.filter(item => item?.op === 'wait')) {
            const [seconds] = Array.isArray(action.args) ? action.args : [];
            requireValue(action.args?.length === 1 && Number.isFinite(seconds) && seconds >= 0 && seconds <= 30,
              `${c.id}/${branch.id} wait 参数需使用 0 至 30 秒`);
          }
        }
        requireValue([...assertions.values()].some(a=>a.branchId===branch.id), `${c.id}分支未关联断言`);
        requireValue(Array.isArray(branch.navigation) && branch.navigation.length === route.steps.length,
          `${c.id}/${branch.id} 分支导航未绑定冻结路线/页面锚点：${route.id} 需要 ${route.steps.length} 步`);
        for (const [i, step] of branch.navigation.entries()) {
          const id = `S${i + 1}`, location = `${c.id}/${branch.id}/${route.id}/${id}`;
          for (const [key, expected] of Object.entries(route.steps[i])) {
            if (!isDeepStrictEqual(step[key], expected)) throw new Error(
              `${location} 分支导航未绑定冻结路线/页面锚点：${key} route-map=${JSON.stringify(expected)} test-cases=${JSON.stringify(step[key])}`);
          }
          requireValue(step.id === id && (step.expectAnchor && typeof step.expectAnchor === 'object' ||
            textValue(step.phaseAnchor) && c.phaseLocators?.[step.phaseAnchor]) && (!step.phaseLocator || c.phaseLocators?.[step.phaseLocator]),
          `${location} 分支导航未绑定冻结路线/页面锚点：核对 id、expectAnchor、phaseAnchor 和 phaseLocator`);
          if (checkNavigation && !generatingPages && !(allowDraftPages && c.draft === true))
            validateNavigationStep(c, step, `${c.id}/${branch.id}/navigation.${id}`);
        }
      }
      for (const assertion of assertions.values()) requireValue([...branches.values()].some(b => b.id === assertion.branchId && b.pointId === assertion.pointId), `${c.id}断言缺少分支绑定`);
      for (const cp of captures.values()) requireValue([...branches.values()].some(b => b.id === cp.branchId && cp.assertionIds.every(id => assertions.get(id)?.branchId === b.id)), `${c.id}采集点分支不一致`);
    }
    if (plan.spec.smoke) requireValue(c.branches?.length, `${c.id}新冒烟用例需要具名分支`);
    for (const a of assertions.values()) {
      const p = points.get(a.pointId); requireValue(p && (c.type === 'page' ? c.routeIds.includes(p.routeId) : p.routeId === c.routeId), `${c.id}/${a.id}测试点路由不一致`);
      refs(a.rowRefs, a.id, new Map(p.rowRefs.map(r => [rowKey(r), true])));
      if (c.type === 'page' && (a.kind === 'visual' || !c.combined)) {
        refs(a.rowRefs, a.id, new Map(routes.get(p.routeId).pageCompareRowRefs.map(ref => [rowKey(ref), true])));
        if (p.captureMode === 'static') {
          const branch = c.branches?.find(item => item.id === a.branchId);
          requireValue(branch?.captureMode === 'static' && isDeepStrictEqual(branch.trigger, [{ op: 'wait', args: [0] }]) && !branch.phaseTrigger,
            `${a.id}静态首屏必须在无交互的同一画面取证`);
        }
        requireValue([...captures.values()].some(cp => cp.region === 'target' && cp.pointId === p.id && cp.assertionIds.includes(a.id)), `${a.id}缺少target独立采集点`);
      }
      requireValue(['functional', 'visual'].includes(a.kind) && Object.hasOwn(a, 'beforeExpected') && Object.hasOwn(a, 'afterExpected'), `${a.id}缺少阶段判据`);
      if (checkPointBindings && c.combined && a.kind === 'functional' && p.functionalExpectation !== undefined) {
        for (const phase of ['before', 'after']) {
          requireValue(isDeepStrictEqual(a[phase + 'Expected'], p.functionalExpectation?.[phase]),
            `${c.id}/${a.branchId}/${a.id} 的 ${phase} 预期与测试点 ${p.id} 不一致：test-cases=${JSON.stringify(a[phase + 'Expected'])}，test-spec=${JSON.stringify(p.functionalExpectation?.[phase])}`);
        }
      }
      for (const r of a.rowRefs) planned.add(JSON.stringify([p.id, rowKey(r)]));
      if (a.allowedDifferenceIds) {
        requireValue(Array.isArray(a.allowedDifferenceIds) && a.allowedDifferenceIds.length && new Set(a.allowedDifferenceIds).size === a.allowedDifferenceIds.length &&
          a.allowedDifferenceIds.every(id => changes.has(id) && a.rowRefs.every(ref => changes.get(id).rowRefs.some(r => rowKey(r) === rowKey(ref)))), `${a.id}允许变化编号或范围无效`);
      }
      if (plan.spec.smoke?.semanticBaselineRequired && (a.allowedDifferences?.length || a.kind === 'functional' && JSON.stringify(a.beforeExpected) !== JSON.stringify(a.afterExpected))) requireValue(a.allowedDifferenceIds?.length, `${a.id}允许差异必须关联冻结依据编号`);
      if (a.kind === 'visual') requireValue([...captures.values()].some(cp => cp.assertionIds.includes(a.id)), `${a.id}缺少视觉采集点`);
    }
    for (const cp of captures.values()) requireValue(Array.isArray(cp.assertionIds) && cp.assertionIds.length && cp.assertionIds.every(a => assertions.has(a)), `${cp.id}证据引用错误`);
  }
  for (const group of groups) {
    const pageCases = [...cases.values()].filter(c => c.type === 'page' && group.routes.some(route => route.id === c.routeId));
    requireValue(pageCases.length === 1, `${group.targetPage}必须有且只有一个页面对比用例`);
    requireValue(group.routes.every(route => pageCases[0].routeIds.includes(route.id)), '页面用例遗漏入口路线');
    const covered = new Set(pageCases[0].assertions.filter(a => a.kind === 'visual').flatMap(assertion => assertion.rowRefs.map(rowKey)));
    requireValue(group.rowRefs.every(ref => covered.has(rowKey(ref))), `${group.targetPage}页面用例未覆盖全部授权行`);
  }
  const missing = [];
  for (const key of required.keys()) {
    if (!planned.has(key) && !gapped.has(key)) missing.push(`必测分支缺少用例/具名缺口: ${key}`);
  }
  const pointRows = new Set(), functionalRows = new Set(), functionalPoints = new Set();
  for (const point of points.values()) for (const ref of point.rowRefs) pointRows.add(rowKey(ref));
  for (const gap of plan.spec.gaps ?? []) for (const ref of gap.rowRefs) {
    pointRows.add(rowKey(ref));
    if (gap.kind === 'functional') {
      functionalRows.add(rowKey(ref));
      if (gap.pointId) functionalPoints.add(JSON.stringify([gap.pointId, rowKey(ref)]));
    }
  }
  for (const c of cases.values()) for (const a of c.assertions) {
    if (a.kind !== 'functional') continue;
    for (const ref of a.rowRefs) {
      functionalRows.add(rowKey(ref));
      functionalPoints.add(JSON.stringify([a.pointId, rowKey(ref)]));
    }
  }
  for (const key of selected.keys()) {
    if (!pointRows.has(key)) missing.push(`选中行无测试点/缺口: ${key}`);
    if (plan.spec.requireFunctionalCoverage === true && !functionalRows.has(key))
      missing.push(`选中行缺少功能断言/功能具名缺口: ${key}`);
  }
  if (plan.spec.requireFunctionalCoverage === true) for (const point of points.values()) for (const ref of point.rowRefs) {
    if (!functionalPoints.has(JSON.stringify([point.id, rowKey(ref)])))
      missing.push(`必要分支缺少功能断言/功能具名缺口: ${point.id}/${rowKey(ref)}`);
  }
  requireValue(!missing.length, missing.join('\n'));
  // Historical bindings retain their original acceptance contract.
  for (const binding of plan.spec.smoke?.bindings ?? []) {
    if (!(binding.testContract >= 3) || generatingPages) continue;
    for (const assessment of binding.assessments) {
      if (!['可选适配', '必须适配'].includes(assessment.category)) continue;
      const key = rowKey({ sourceId: binding.sourceId, rowId: assessment.rowId });
      if (selected.get(key)?.ruleId?.toUpperCase() !== 'CH2026031846233') continue;
      const applies = item => item.rowRefs.some(ref => rowKey(ref) === key);
      const gap = plan.spec.gaps?.some(g => applies(g) && g.kind === 'functional' && g.evidenceKind === 'hitTest');
      if (gap) continue;
      const covered = [...cases.values()].some(c => c.assertions.some(a => {
        if (a.kind !== 'functional' || !applies(a)) return false;
        const probe = points.get(a.pointId)?.hitTest;
        if (probe?.axis !== 'y' || ![probe.originalRange, probe.changedRange].every(range =>
          Array.isArray(range) && range[0] <= 0 && range[1] >= 1)) return false;
        const branch = c.branches?.find(b => b.id === a.branchId);
        const phases = binding.mode === 'COMPARE' ? ['before', 'after'] : ['after'];
        return phases.every(phase => distinguishesHitRegions(branch?.trigger ?? c.phaseActions?.[branch?.phaseTrigger]?.[phase], probe));
      }));
      requireValue(covered, `${key} 热区高度变更需要带 hitTest 依据和差异带 click_at 的功能分支，或登记 evidenceKind:hitTest 的功能缺口`);
    }
  }
  return { selectedRows: selected.size, points: points.size, cases: cases.size };
}
