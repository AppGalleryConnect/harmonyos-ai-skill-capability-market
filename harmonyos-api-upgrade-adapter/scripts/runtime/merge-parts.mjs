import { mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { pathExists, sha256 } from '../shared/io/fs-utils.mjs';
import { requireValue, identifier, rowKey } from './contracts.mjs';
import { inspectJobs, readJobs } from './part-progress.mjs';
import { verifySmokeScope } from "./smoke-scope.mjs";
import { verifySemanticBaseline, collectBaselineSources } from './semantic-baseline.mjs';
import { resolveNavigation } from './page-cases.mjs';
import { checkPreparedPlan, routeIssues } from './plan-issues.mjs';
import { beforeCaseDesign } from './before-case-design.mjs';
import { inside, writeJson } from './io.mjs';

function addUnique(target, items, label) {
  const index = new Map(target.map(item => [item.id.toLowerCase(), item]));
  for (const item of items) {
    const key = identifier(item.id).toLowerCase();
    const prior = index.get(key);
    if (prior) requireValue(isDeepStrictEqual(prior, item), `${label} 定义冲突 ${item.id}`);
    else {
      index.set(key, item);
      target.push(item);
    }
  }
}

function appendDistinct(target, items) {
  for (const item of items) if (!target.some(prior => isDeepStrictEqual(prior, item))) target.push(item);
}

export function mergeRoutes(plan, parts) {
  const { routeMap, spec } = plan;
  const scope = routeMap.pageComparison;
  requireValue(scope?.bindings?.length, '合并路线前先用 page-scope 登记授权');
  const approved = new Set(scope.bindings.flatMap(binding => binding.approvedRows.map(({ rowId }) =>
    rowKey({ sourceId: binding.sourceId, rowId }))));
  scope.gaps = scope.gaps.filter(gap=>!scope.generatedGaps?.some(old=>isDeepStrictEqual(old,gap)));
  for (const route of routeMap.routes) {
    const previous=scope.generatedLinks?.find(link=>link.id===route.id);
    if (previous && isDeepStrictEqual(previous.refs,route.pageCompareRowRefs)) delete route.pageCompareRowRefs;
  }
  for (const part of parts) appendDistinct(scope.gaps, part.routes.pageGaps ?? []);
  const accounted = new Set(scope.gaps.flatMap(gap => gap.rowRefs.map(rowKey)));
  for (const { id, routes: part } of parts) {
    requireValue(Object.keys(part).every(key => ['schemaVersion', 'routes', 'points', 'unresolved', 'gaps', 'pageGaps'].includes(key)),
      `${id} 路线分片含未知字段；分类和授权由工具维护`);
    const routes=structuredClone(part.routes);
    for (const route of routes) {
      if (route.blockedReason && !route.steps?.length) delete route.pageCompareRowRefs;
      const prior=routeMap.routes.find(old=>old.id===route.id);
      for (const [i,evidence] of (route.sourceEvidence ?? []).entries()) {
        const existing=prior?.sourceEvidence?.[i];
        if (existing && evidence.text===undefined && existing.fileSha256) {
          evidence.text=existing.text;
          evidence.fileSha256 ??=existing.fileSha256;
        }
      }
    }
    addUnique(routeMap.routes, routes, '路线');
    addUnique(spec.points, part.points ?? [], '测试点');
    appendDistinct(routeMap.unresolved ??= [], part.unresolved ?? []);
    appendDistinct(spec.gaps ??= [], part.gaps ?? []);
  }
  const byId=(a,b)=>a.id.localeCompare(b.id,'en');
  routeMap.routes.sort((a,b)=>Number(!!a.blockedReason)-Number(!!b.blockedReason) || byId(a,b));
  const order=new Map(routeMap.routes.map((route,i)=>[route.id,i]));
  spec.points.sort((a,b)=>order.get(a.routeId)-order.get(b.routeId) || byId(a,b));
  scope.generatedLinks=[];
  for (const route of routeMap.routes) {
    if (route.blockedReason || !route.targetPage || !route.steps?.length || route.pageCompareRowRefs!==undefined) continue;
    const refs=route.rowRefs.filter(ref=>approved.has(rowKey(ref)) && !accounted.has(rowKey(ref)));
    if (refs.length) {
      route.pageCompareRowRefs=refs;
      scope.generatedLinks.push({id:route.id,refs:structuredClone(refs)});
    }
  }
  const covered = new Set(routeMap.routes.flatMap(route => route.pageCompareRowRefs ?? []).map(rowKey));
  const blocked=new Map();
  for (const route of routeMap.routes.filter(route => route.blockedReason)) for (const ref of route.rowRefs) {
    const key=rowKey(ref);
    if (!approved.has(key) || covered.has(key) || accounted.has(key)) continue;
    const gap=blocked.get(key) ?? {rowRefs:[ref],reasons:new Set(),codes:new Set()};
    gap.reasons.add(route.blockedReason);
    gap.codes.add(route.reasonCode ?? 'OTHER');
    blocked.set(key,gap);
  }
  scope.generatedGaps=[...blocked.values()].map(({rowRefs,reasons,codes})=>({
    rowRefs,reason:[...reasons].join('；'),reasonCode:codes.size===1 ? [...codes][0] : 'OTHER'
  }));
  scope.gaps.push(...structuredClone(scope.generatedGaps));
}

function mergeCases(plan, parts) {
  const cases = new Map(plan.cases.cases.map(c => [c.id, c]));
  const points = new Map(plan.spec.points.map(p => [p.id, p]));
  const changed = new Set(), updates = [];
  for (const { id, cases: data, spec } of parts) {
    const owned = new Set();
    for (const c of Array.isArray(data) ? data : data.cases) {
      const original = cases.get(c.id);
      requireValue(original?.draft === true && !changed.has(c.id), `${id} 未知、已完成或重复用例 ${c.id}`);
      requireValue(c.type === original.type && c.routeId === original.routeId && isDeepStrictEqual(c.routeIds, original.routeIds),
        `${id}/${c.id} 不允许改变草稿页面路线`);
      requireValue(Array.isArray(c.branches) && c.branches.length && Array.isArray(c.assertions) && c.assertions.length &&
        Array.isArray(c.capturePoints) && c.preconditions && c.steps?.length, `${id}/${c.id} 需要完整用例`);
      for (const b of original.branches) owned.add(b.pointId);
      cases.set(c.id, c);
      changed.add(c.id);
    }
    if (!spec) continue;
    requireValue(Object.keys(spec).every(key => ['schemaVersion', 'pointUpdates', 'allowedChanges'].includes(key)),
      `${id} 规格分片含未知字段`);
    for (const update of spec.pointUpdates ?? []) {
      requireValue(owned.has(update.id) && points.has(update.id) && Object.keys(update).every(key =>
        ['id', 'functionalExpectation', 'initialState', 'hitTest', 'captureMode'].includes(key)), `${id} 越界测试点更新 ${update.id}`);
    }
    addUnique(updates, spec.pointUpdates ?? [], '测试点更新');
    addUnique(plan.spec.allowedChanges ??= [], spec.allowedChanges ?? [], '允许变化');
  }
  for (const update of updates) {
    const point = points.get(update.id);
    for (const [field, value] of Object.entries(update)) {
      requireValue(!Object.hasOwn(point, field) || isDeepStrictEqual(point[field], value),
        `${update.id} 已有 ${field} 与分片冲突，请核对原预期`);
      point[field] = value;
    }
  }
  plan.cases.cases = [...cases.values()];
  return [...changed];
}

export async function diagnosePlan(plan, { extract = false } = {}) {
  let issues;
  if (plan.cases) {
    try {
      const cases = resolveNavigation(plan.cases, plan.routeMap);
      issues = checkPreparedPlan({ ...plan, cases });
    } catch (error) {
      issues = routeIssues(plan);
      issues.errors.push(...error.message.split('\n'));
    }
  } else issues = routeIssues(plan);
  const bindings = plan.routeMap.pageComparison?.bindings;
  if (bindings?.length) {
    try { await collectBaselineSources(plan, bindings, { extract }); }
    catch (error) { issues.errors.push(...error.message.split('\n')); }
  }
  return issues;
}

const inputs = { sources: 'sources.json', routeMap: 'route-map.json', spec: 'test-spec.json', cases: 'test-cases.json' };
async function readInputs(directory) {
  const plan = { schemaVersion: 1 }, hashes = new Map();
  for (const [key, name] of Object.entries(inputs)) {
    const file = await inside(directory, name);
    if (['spec', 'cases'].includes(key) && !await pathExists(file)) continue;
    const bytes = await readFile(file);
    hashes.set(name, sha256(bytes));
    plan[key] = JSON.parse(bytes);
  }
  return { plan, hashes };
}

export async function checkPlanDirectory(directory) {
  const { plan } = await readInputs(directory);
  const issues=await diagnosePlan(plan);
  return {...issues,locatorRevision:'revise-locators 仅允许为已有 key 的 phaseActions 选择器补充 type；改变业务判据须返回第 5 步'};
}

export function refineLocators(cases, edits) {
  const draft=structuredClone(cases);
  requireValue(Array.isArray(edits) && edits.length,'定位修订需要非空数组');
  for (const [index,edit] of edits.entries()) {
    const fail=`修订 [${index}] 仅允许为已有 key 的选择器补充 type`;
    requireValue(edit && Object.keys(edit).every(k=>['caseId','trigger','phase','step','arg','key','type'].includes(k))
      && ['before','after'].includes(edit.phase) && [edit.step,edit.arg].every(n=>Number.isSafeInteger(n)&&n>=0)
      && [edit.caseId,edit.trigger,edit.key,edit.type].every(s=>typeof s==='string' && s.trim()),fail);
    const actions=draft.cases.find(c=>c.id===edit.caseId)?.phaseActions;
    requireValue(actions && Object.hasOwn(actions,edit.trigger),fail);
    const selector=actions[edit.trigger][edit.phase]?.[edit.step]?.args?.[edit.arg];
    requireValue(selector?.key===edit.key && selector.type===undefined,fail);
    selector.type=edit.type;
  }
  return draft;
}

export async function reviseLocators(directory,edits,output) {
  const {plan,hashes}=await readInputs(directory);
  const baselineFile=await inside(directory,'semantic-baseline.json');
  const bytes=await readFile(baselineFile), baseline=JSON.parse(bytes);
  const omitted=await verifySmokeScope(plan);
  requireValue((plan.spec.smoke?.bindings ?? []).every(b=>!b.baselineSha256 || b.baselineSha256===sha256(bytes)), '定位修订必须沿用原基线');
  for (const cases of [plan.cases,refineLocators(plan.cases,edits)]) {
    const candidate={...plan,cases};
    const issues=await diagnosePlan(candidate);
    requireValue(!issues.errors.length,issues.errors.join('\n'));
    verifySemanticBaseline(baseline,{...candidate,cases:resolveNavigation(cases,plan.routeMap)},omitted);
    plan.cases=cases;
  }
  requireValue(isDeepStrictEqual(hashes,(await readInputs(directory)).hashes) && bytes.equals(await readFile(baselineFile)), '修订期间计划或基线已变化');
  await writeJson(output,plan.cases,true);
  return {output,changes:edits.length,acceptance:false};
}

export async function mergeParts(directory, manifest, output, { partial = false, beforeDirectory } = {}) {
  const jobs = await readJobs(manifest), kind = jobs[0].kind;
  const snapshot = await inspectJobs(jobs);
  const pending = snapshot.filter(job => !job.complete).map(job => job.id);
  requireValue(partial || !pending.length, `分片尚未完整：${pending.join(', ')}`);
  const parts = snapshot.filter(job => job.complete).map(job =>
    ({ id: job.id, ...Object.fromEntries(job.files.map(f => [f.field, f.data])) }));
  requireValue(parts.length, '没有可合并的完整分片');
  const { plan, hashes } = await readInputs(directory);
  for (const file of ['semantic-baseline.json', 'plan.json']) {
    requireValue(!await pathExists(path.join(directory, file)), '仅合并封存和 assemble 前的准备文件');
  }
  let replaced = [];
  if (kind === 'routes') {
    requireValue(!plan.cases && !plan.spec?.smoke, '路线合并在 smoke-scope 和生成用例前执行');
    plan.spec ??= { schemaVersion: 1, points: [], gaps: [] };
    mergeRoutes(plan, parts);
  } else {
    requireValue(plan.cases && plan.spec?.smoke?.mode === 'COMPARE', '先生成前后对比页面草稿');
    await beforeCaseDesign(beforeDirectory ?? path.join(directory, 'packages'));
    replaced = mergeCases(plan, parts);
  }
  const issues = await diagnosePlan(plan, { extract: kind === 'routes' });
  // Publish only editable inputs. Keep previous batches, scripts and execution evidence intact.
  const dest = path.resolve(output), parent = path.dirname(dest);
  await mkdir(parent, { recursive: true });
  requireValue(!await pathExists(dest), '合并输出必须使用新目录');
  const staging = await mkdtemp(path.join(parent, '.merge-'));
  try {
    for (const [key, name] of Object.entries(inputs)) if (plan[key]) await writeJson(path.join(staging, name), plan[key], true);
    requireValue(isDeepStrictEqual(hashes, (await readInputs(directory)).hashes), '合并期间准备文件发生变化');
    const latest = await inspectJobs(jobs);
    for (const [i, job] of snapshot.entries()) if (job.complete) {
      requireValue(isDeepStrictEqual(job.files.map(f => f.digest), latest[i].files.map(f => f.digest)), `${job.id} 合并期间分片发生变化`);
    }
    await rename(staging, dest);
  } finally { await rm(staging, { recursive: true, force: true }); }
  return { status: pending.length || issues.errors.length ? 'NEEDS_REVIEW' : 'MERGED', directory: dest,
    merged: parts.map(part => part.id), pending, replaced, ...issues };
}
