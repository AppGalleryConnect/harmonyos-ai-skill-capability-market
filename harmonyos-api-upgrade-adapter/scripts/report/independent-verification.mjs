import path from 'node:path';
import { readFile, readdir } from 'node:fs/promises';
import { readDeviceSummary } from '../runtime/task-report.mjs';
import { rowKey } from '../runtime/contracts.mjs';
import { differenceCandidates } from '../runtime/report-html.mjs';
import { readSealedRunManifest } from '../runtime/runs.mjs';
import { inside } from '../runtime/io.mjs';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { normalizeComparablePath } from '../shared/platform/paths.mjs';
import { runtimeRowStatuses } from '../shared/platform/runtime-verdict.mjs';

const h = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const labels = { pass:'通过', fail:'失败', blocked:'执行受阻', gap:'计划缺口', omitted:'未实施',
  expired:'批准失效', narrowed:'主动缩小', stale:'证据失效', waiting:'待执行', unknown:'原因待核实' };
const verdict = { PASS:'通过', FAIL:'失败', STALE:'证据过期', NOT_RUN:'未执行', SAME:'一致', UNEXPECTED_CHANGE:'非预期变化',
  EXPECTED_CHANGE:'获批差异', NOT_REQUIRED:'不适用', UNVERIFIED:'未验证', REGRESSION:'回归' };
const show = value => verdict[value] ?? value ?? '未记录';

// Execution receipts document attempts only. They never contribute a verdict.
async function attempts(state, history, resource) {
  const base = state.participant.outputLayout.evidenceDirectory;
  const roots = new Set(history.filter(item=>item.audit).map(item=>item.root));
  try {
    const directory = await inside(base,path.join('runtime','runs'));
    for (const entry of await readdir(directory,{withFileTypes:true}))
      if (entry.isDirectory()) roots.add(path.join(directory,entry.name));
  } catch (error) { if (error.code!=='ENOENT') throw error; }
  const seen = new Map();
  for (const root of roots) {
    try {
      const file = await inside(root,'execution.json');
      const bytes = await readFile(file), receipt = JSON.parse(bytes);
      if (receipt.trial || !receipt.runId || seen.has(receipt.runId) || !['FINISHED','BLOCKED'].includes(receipt.status)) continue;
      const manifest = await readSealedRunManifest(root);
      if (!manifest.directExecution || manifest.runId!==receipt.runId || manifest.mode!==receipt.mode) continue;
      const planFile = await inside(root,path.join('inputs','plan.json'));
      const planBytes = await readFile(planFile);
      if (manifest.hashes['inputs/plan.json']!==sha256(planBytes) ||
        !JSON.parse(planBytes).sources.some(source=>source.sha256===state.raw.sha256)) continue;
      state.snapshots.push({file,hash:sha256(bytes)},{file:planFile,hash:sha256(planBytes)});
      seen.set(receipt.runId,{...receipt,link:await resource(file,receipt.runId,false)});
    } catch { /* Unverifiable attempts are not counted as formal runs. */ }
  }
  return seen;
}

function verificationReason(status,row,run,excluded,invalid) {
  if (status==='PASS' || status==='FAIL') return status.toLowerCase();
  if (excluded) return /批准.*失效/.test(excluded) ? 'expired' : /未实施/.test(excluded) ? 'omitted' : 'narrowed';
  if (!run) return invalid ? 'stale' : 'waiting';
  const reason = row.gaps.join(' ');
  if (/LOGIN_REQUIRED|BLOCKED/.test(reason) || rowIssues(run,row).length) return 'blocked';
  if (!row.cases.length && row.gaps.length || /计划缺口|无可执行|缺少用例/.test(reason)) return 'gap';
  return row.coverage==='NOT_RUN' ? 'waiting' : 'unknown';
}

function rowIssues(run,row) {
  return (run?.audit.issues ?? []).filter(issue=>issue.rowRefs?.some(ref=>rowKey(ref)===rowKey(row)));
}

export function visualEvidence(row,run,pages) {
  if (!run) return '';
  const phases = run.audit.mode==='COMPARE' ? ['before','after'] : ['after'];
  const notes = [...new Set(phases.flatMap(phase=>(row[phase]?.assertions ?? [])
    .filter(a=>a.kind==='visual' && typeof a.actual==='string' && /未入镜|未显示目标|目标不可见|补充证据|未覆盖目标/.test(a.actual))
    .map(a=>a.actual)))];
  const source = run.plan.sources.find(s=>s.sourceId===row.sourceId);
  const candidates = new Set(pages.filter(p=>p.rowRefs.some(ref=>rowKey(ref)===rowKey(row)))
    .flatMap(page=>differenceCandidates(page,source)).map(r=>`第 ${r.logicalRow} 行 · ${r.ruleId} · ${r.codeLocation}`));
  const captured = phases.every(phase=>{
    const assertions = row[phase]?.assertions?.filter(a=>a.kind==='visual') ?? [];
    return assertions.length && assertions.every(a=>a.actual && row[phase].screenshots?.some(image=>
      image.runId===run.audit.runId && image.phase===phase && image.caseId===a.caseId &&
      (!a.branchId || a.branchId===image.branchId) && (!a.captureId || a.captureId===image.captureId)));
  });
  const result = run.audit.mode==='COMPARE' ? row.visualDifference : row.after?.visual;
  const direct = captured && !notes.length && ['PASS','FAIL','SAME','EXPECTED_CHANGE','REGRESSION','UNEXPECTED_CHANGE'].includes(result);
  const visual = direct ? h(show(result)) : '未单独核实' + (notes.length ? '' : captured ? '（缺少独立判定）' : '（缺少截图或视觉断言）');
  const page = run.audit.mode==='COMPARE' ? ' · 页面整体比较 '+h(show(row.pageDifference)) : '';
  return `<p>修改后功能断言 ${h(show(row.after?.functional))} · 修改点视觉核验 ${visual}${page}</p>`
    + notes.map(note=>`<p>视觉覆盖限制（其他场景仅作补充） · ${h(note)}</p>`).join('')
    + (candidates.size ? `<p>同位置候选变更，根因未确认 · ${h([...candidates].join('；'))}</p>` : '');
}

export async function independentVerification(state, resource) {
  const progress = state.progress.value ?? {};
  const registered = progress.verificationSources?.some(ref=>ref.kind==='runtime') || progress.runtimeReportHistory?.length;
  if (!registered && !progress.decisions?.runtime?.selections?.length) return null;
  const report = await readDeviceSummary(state);
  state.snapshots.push(...report.snapshots);
  const executions = await attempts(state,report.history,resource);
  return deviceModel(state,report,executions,resource);
}

export async function deviceModel(state,report,executions,resource) {
  const {summary,history,rowEvidence,rowStatuses,selections} = report;
  const registered = history.some(item=>item.reference);
  const audits = new Map(), identities = new Map();
  const registration = [...(state.progress?.value?.runtimeReportHistory ?? []),
    ...(state.progress?.value?.verificationSources ?? []).filter(ref=>ref.kind==='runtime')];
  const fileFor = run => path.resolve(state.participant.outputLayout.deliveryDirectory,run.reference.record);
  const keyFor = run => JSON.stringify([normalizeComparablePath(fileFor(run)),run.reference.sha256]);
  const order = new Map();
  for (const reference of registration) {
    const key=keyFor({reference});
    if (!order.has(key)) order.set(key,order.size);
  }
  const ordered = history.filter(r=>r.reference).sort((a,b)=>(order.get(keyFor(a)) ?? 0)-(order.get(keyFor(b)) ?? 0));
  for (const run of ordered) {
    const key = keyFor(run), root = normalizeComparablePath(fileFor(run));
    if (!identities.has(root)) identities.set(root,new Set());
    identities.get(root).add(run.reference.sha256);
    if (!audits.has(key)) audits.set(key,{...run,used:[],refs:[]});
    else if (run.audit && !audits.get(key).audit) Object.assign(audits.get(key),run);
    audits.get(key).refs.push(run.reference);
  }
  for (const [key,run] of rowEvidence) audits.get(keyFor(run)).used.push(key);
  const ids = [...audits.values()].map(item=>item.audit?.runId).filter(Boolean);
  for (const item of audits.values()) {
    const id = item.audit?.runId;
    if (typeof id!=='string' || !id) continue;
    let length=8;
    while (length<id.length && ids.some(other=>other!==id && other.startsWith(id.slice(0,length)))) length++;
    item.link=await resource(fileFor(item),'查看审计 · '+id.slice(0,length),false);
  }
  const installations = {};
  for (const run of new Set(rowEvidence.values())) {
    const receipt = executions.get(run.audit.runId);
    for (const event of receipt?.events ?? []) {
      if (event.type==='installed' && ['before','after'].includes(event.phase))
        installations[event.phase] ??= receipt.link;
    }
  }
  const reasons = new Map(selections.flatMap(s=>(s.excludedRows ?? []).map(r=>[rowKey({...r,sourceId:s.sourceId}),r.reason])));
  const rows = summary.rows.map(row=>{
    const key=rowKey(row), run=rowEvidence.get(key), excluded=reasons.get(key);
    const invalid = !run && history.find(item=>item.reference?.sourceId===row.sourceId && item.reference.rowIds?.includes(row.rowId));
    const status=rowStatuses.get(key), kind=verificationReason(status,row,run,excluded,invalid);
    const visual=visualEvidence(row,run,summary.pageComparisons);
    const reason=[...new Set([excluded,...row.gaps,invalid?.disposition,
      ...rowIssues(run,row).map(issue=>issue.reason || issue.reasonCode)].filter(Boolean))].join('；');
    return {kind,executed:report.executed?.has(key) ?? false,number:row.logicalRow,location:row.codeLocation,source:row.sourceId,reason,visual,
      link:run ? audits.get(keyFor(run)).link : '', status};
  });
  const {selected,passed,failed,unverified}=summary.acceptance;
  const scope=summary.scope;
  const trusted=scope && scope.authorized===selected;
  const status=scope?.authorized===0 ? '无设备验证范围' : failed?'存在失败':trusted && selected && passed===selected?'授权范围全部通过':
    passed?'部分完成':!registered && !executions.size?'未运行':'未验证';
  const counts=`${trusted?'授权':'可核实'} ${selected} 处 · 通过 ${passed} · 失败 ${failed} · 未验证 ${unverified}`;
  const pending=state.projectedRows.filter(row=>row['处理结论']==='待决策').length;
  const overview=[pending ? `工程部分完成，${pending} 处待决策` : '',status,counts].filter(Boolean).join(' · ');
  const attemptsText=registered && (!executions.size || ids.some(id=>!executions.has(id))) ? '未知' : executions.size;
  const conflicts=summary.problems.filter(p=>p.includes('冲突'));
  const scopeDisplay=trusted ? {...scope} : null;
  if (scopeDisplay?.planned && !rowEvidence.size && (registered || executions.size)) scopeDisplay.executed='未知';
  const log=[...executions.values()].sort((a,b)=>String(a.startedAt).localeCompare(String(b.startedAt)))
    .map(e=>`<p>${e.link} · ${h(e.status==='BLOCKED'?'执行受阻':'执行结束')} ${h(e.reason)}</p>`).join('');
  const records=[...audits.values()].map(item=>{
    const {audit,used,refs,disposition}=item;
    const anomaly=identities.get(normalizeComparablePath(fileFor(item))).size>1?'同路径登记哈希冲突 · ':'';
    if (!audit || !Array.isArray(audit.rows) || !item.link) return `<p>${anomaly}${h(item.reference.record)} · ${h(disposition)}</p>`;
    const relevant=audit.rows.filter(row=>refs.some(ref=>!ref.rowIds || ref.sourceId===row.sourceId && ref.rowIds.includes(row.rowId)));
    const passedRows=relevant.filter(row=>runtimeRowStatuses(audit,row.sourceId,[row.rowId])[row.rowId]==='PASS');
    const adopted=relevant.filter(row=>used.includes(rowKey(row)));
    const numbers=items=>items.map(r=>r.logicalRow).join('、') || '无';
    const partial=relevant.length && relevant.every(row=>row.coverage) ? relevant.filter(row=>row.coverage==='PARTIAL').length : '未知';
    return `<details><summary>${anomaly}${h(audit.runId)} · 本轮通过 ${passedRows.length} 处 · 部分取证 ${partial} · 最终采纳 ${adopted.length} 处</summary>
      <p>本轮通过行号 ${h(numbers(passedRows))} · 采纳行号 ${h(numbers(adopted))}</p>
      <p>${adopted.length && adopted.length<relevant.length?'其余行未采纳，另有有效证据或不在当前授权内':h(disposition)} · ${item.link}</p></details>`;
  }).join('');
  const used=[...audits.values()].filter(a=>a.used.length).length;
  const meta=`原始 ${state.raw.rowIds.length} 处 · 正式运行 ${attemptsText} 次 · 登记审计 ${audits.size} 份 · 最终采纳 ${used} 份`;
  const detail=`<details class="iv-fold"><summary>已登记设备审计 · ${audits.size} 份</summary><p class="caption">${h(meta)}</p>${records}</details>
    ${log ? '<details class="iv-fold"><summary>正式运行记录 · '+executions.size+' 次</summary>'+log+'</details>' : ''}`;
  return {overview,status,rows,scope:scopeDisplay,passed,failed,unverified,conflicts,detail,meta,
    installations,comparison:summary.comparisonBasis, basis:summary.comparisonBasis?.reason,packages:summary.packages,
    skipped:!registered && !executions.size && state.progress?.value?.decisions?.runtime?.environment?.status==='SKIPPED',
    mode:summary.mode ?? selections[0]?.mode};
}

const toneOf = kind => kind === 'pass' ? 'pass' : kind === 'fail' ? 'fail' : 'warn';

// 逐行结果沿用原来的四列（来源行、最终验收、代码位置、证据与原因），改用报告现有的表格样式；
// 按结论筛选保留为胶囊样式的单选，默认展示全部行。
function distribution(model,index) {
  const {rows}=model;
  const groups = [
    {kind:'pass', label:'通过', count:model.passed},
    {kind:'fail', label:'失败', count:model.failed},
    {kind:'unverified', label:'未验证', count:model.unverified},
    ...Object.entries(labels).filter(([kind]) => kind !== 'pass' && kind !== 'fail')
      .map(([kind,label]) => ({kind,label,count:rows.filter(row => row.kind === kind).length})).filter(group => group.count)
  ];
  const name='iv-filter-'+index;
  const option=(kind,label,checked=false)=>`<label class="iv-option iv-${kind}"><input type="radio" name="${name}" value="${kind}"${checked?' checked' : ''}><span>${h(label)}</span></label>`;
  const list=rows.map(row=>{
    const accepted=row.status==='UNVERIFIED'?`${show(row.status)} · ${labels[row.kind]}`:show(row.status);
    return `<tr class="iv-${row.kind}"><td data-label="来源行">${h(row.source)} · ${h(row.number)}</td>
    <td data-label="最终验收"><span class="status-pill pill-${toneOf(row.kind)}">${h(accepted)}</span></td>
    <td data-label="代码位置"><code class="path">${h(row.location)}</code></td><td data-label="证据与原因">${row.link} ${h(row.reason)}${row.visual}</td></tr>`;
  }).join('');
  return `<fieldset class="iv-filter"><legend>逐行验证结果 · ${rows.length} 处</legend>
    <div class="verify-options">${groups.map(g=>option(g.kind,`${g.label} ${g.count} 处`)).join('')}${option('all','全部',true)}${option('closed','收起')}</div>
    <div class="rows-table-scroll iv-list" role="region" tabindex="0"><table class="rows-table"><colgroup><col style="width:13%"><col style="width:15%"><col style="width:31%"><col></colgroup><thead><tr><th>来源行</th><th>最终验收</th><th>代码位置</th><th>证据与原因</th></tr></thead>
    <tbody>${list}</tbody></table></div></fieldset>`;
}

export function deviceSummary({scope,mode,passed,failed,rows,skipped}) {
  if (!scope) return '历史授权范围无法核实，仅展示可核实记录。';
  const {authorized,executed}=scope;
  if (!authorized) return '本次没有选定需要真机验证的调用。';
  const action=mode==='COMPARE'?'真机前后对比':mode==='AFTER_ONLY'?'修改后的真机验证':'真机验证';
  const subject=`本次选定的 ${authorized} 处调用`;
  if (passed===authorized) return subject+'已完成'+action+'，验证通过。';
  if (!Number.isInteger(executed)) return subject+'缺少有效的逐行证据，无法核实实际执行数量。';
  const pending=authorized-executed;
  if (!pending) return subject+'均已执行'+action+'，'+(failed?'存在验证失败的调用。':'验证结果尚未全部确认。');
  // 部分取证也算已执行，不能直接用未验证数量推算未执行数量。
  const remaining=rows.filter(row=>!row.executed);
  const reasons=remaining.map(row=>row.kind==='waiting' && skipped ? '已跳过真机执行' : row.reason || labels[row.kind]);
  const summary=[...new Set(reasons)].join('、');
  const reason=summary.length<=64 ? summary
    : [...new Set(remaining.map(row=>labels[row.kind]))].join('、')+'，详见逐行验证结果';
  const missing=remaining.some(row=>row.kind==='stale')?'缺少有效执行记录':'未执行';
  return `本次选定 ${authorized} 处调用进行${action}，${pending} 处${missing}（${reason}）。`;
}

export function verificationPanel(model,index) {
  const {rows}=model;
  const warnings=rows.filter(r=>r.kind==='fail' || r.visual.includes('视觉覆盖限制')).map(r=>
    `<details><summary>第 ${h(r.number)} 行 · ${r.kind==='fail'?'验收失败':'视觉覆盖限制'} · ${h(r.location)}</summary>${r.visual}${r.link}</details>`).join('');
  return `<div class="device-verify">
    ${model.conflicts.map(c=>'<p class="iv-error">'+h(c)+'</p>').join('')}${warnings}
    ${distribution(model,index)}${model.detail}</div>`;
}

// 各阶段的日志跟随对应构建，问题明细放在表后，避免嵌套表格。
export function buildComparison(project,builds,renderSummary,renderIssues) {
  const rows=builds.map(entry=>{
    const before=entry.phase==='baseline', phase=project.mode==='deprecated'?entry.name:before?'适配前':entry.phase==='final'?'修改后':entry.name;
    const stage=before?'before':'after';
    const candidate=project.device?.packages?.[stage];
    const item=entry.receiptHash && candidate?.buildBinding?.sha256===entry.receiptHash ? candidate : null;
    const install=item && project.device.installations[stage];
    const summary=renderSummary(entry, true);
    const explanation=entry.details?.length > 48 || entry.kotlinBuild
      ? '<details><summary>查看说明</summary>'+summary+'</details>' : summary;
    const target=(before?project.configuration.oldTarget:project.configuration.target) || '未记录';
    const receipt=install ? '<p class="caption">设备安装回执 · '+install+'</p>' : '';
    const logs = entry.evidence.length ? '<details><summary>完整日志文件</summary><div class="detail-body">'
      + entry.evidence.join('<br>') + receipt + '</div></details>' : receipt || '—';
    const tone=entry.status==='PASS'?'pass':entry.status==='FAIL'?'fail':'warn';
    return `<tr><td data-label="阶段">${h(phase)}</td><td data-label="构建结果"><span class="status-pill pill-${tone}">${h(show(entry.status))}</span></td>
      <td data-label="配置 target">${h(target)}</td>
      <td data-label="说明">${explanation}</td><td data-label="构建证据">${logs}</td></tr>`;
  }).join('');
  const evidence=builds.map(entry=>{
    const content=renderIssues(entry);
    return content ? `<section class="build-evidence"><h4>${h(entry.name)}</h4>${content}</section>` : '';
  }).join('');
  const table = rows ? '<div class="verify-table-wrap"><table class="verify-table build-table">'
    + '<colgroup><col style="width:13%"><col style="width:15%"><col style="width:18%"><col><col style="width:21%"></colgroup>'
    + '<thead><tr><th>阶段</th><th>构建结果</th><th>配置 target</th><th>说明</th><th>构建证据</th></tr></thead><tbody>'
    + rows + '</tbody></table></div>' : '';
  const basis=project.device?.basis?.split('。').filter(sentence=>!sentence.startsWith('target 编码 ')).join('。');
  return table+(basis ? '<p>'+h(basis)+'</p>' : '')+evidence;
}
