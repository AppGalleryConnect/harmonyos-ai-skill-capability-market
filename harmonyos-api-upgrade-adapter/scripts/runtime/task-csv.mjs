import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { readTask } from '../shared/platform/task-context.mjs';
import { taskProject } from '../shared/platform/group-results.mjs';
import { physicalOutput } from '../shared/platform/generated-output.mjs';
import { samePath } from '../shared/platform/paths.mjs';
import { readTaskView } from '../shared/platform/task-view.mjs';
import { matchesUpgradeResult } from '../shared/format/upgrade-results.mjs';
import { writeProjectCsv } from '../csv/project.mjs';
import { recordVerification } from '../csv/verification.mjs';
import { writeReport } from './report.mjs';
import { verifyRun } from './runs.mjs';
import { assertSourceMatches } from './contracts.mjs';
import { verifySmokeScope } from './smoke-scope.mjs';
import { runtimeRowStatuses, acceptanceCounts } from '../shared/platform/runtime-verdict.mjs';

export async function taskForOutput(output, { includeTaskReportDirectory = false } = {}) {
  const physical=await physicalOutput(output);
  for (let directory=path.dirname(physical); ; directory=path.dirname(directory)) {
    const taskFile=path.join(directory,'.internal','task.json');
    try {
      const index=JSON.parse(await readFile(taskFile,'utf8'));
      if (typeof index.taskFile!=='string' || !samePath(await physicalOutput(index.taskFile),await physicalOutput(taskFile))) throw new Error('任务上下文路径不一致');
      const task=await readTask(index.taskFile);
      if (includeTaskReportDirectory &&
        samePath(await physicalOutput(path.join(task.taskDirectory, 'upgrade')), path.dirname(physical)))
        return { taskFile: task.taskFile };
      for (const participant of task.participants) if(participant.mode==='upgrade' && participant.outputLayout
        && samePath(await physicalOutput(participant.outputLayout.deliveryDirectory),path.dirname(physical)))
        return {taskFile:task.taskFile,projectPath:participant.projectRoot,projectKey:participant.projectKey};
      return null;
    } catch (error) { if(error.code!=='ENOENT') throw error; }
    if (directory===path.dirname(directory)) return null;
  }
}

export async function writeTaskRuntimeCsv({runDirectory,sourceId,taskFile,projectPath,projectKey,output,legacyResults}) {
  const options={taskFile,projectPath,projectKey,mode:'upgrade'}, {participant}=await taskProject(options);
  const view=await readTaskView(participant,'upgrade',{strict:true}), {plan}=await verifyRun(runDirectory);
  const source=plan.sources.find(item=>item.sourceId===sourceId);
  if (!source || source.sha256!==view.raw.sha256) throw new Error('runtime 来源与当前任务原扫描不一致');
  assertSourceMatches(source,view.raw);
  const selected=source.rows.filter(row=>row.selected).map(row=>row.rowId);
  const currentSmoke=view.progress.value.decisions?.runtime?.selections?.find(item=>item.sourceId===sourceId);
  if (currentSmoke) {
    if (!plan.spec.smoke) throw new Error('当前已授权新冒烟测试，旧计划不能替代；重新执行smoke-scope');
    await verifySmokeScope(plan);
  }
  if (!plan.spec.smoke && selected.some(id=>view.canonical.get(id)?.outcome==='NOT_IMPLEMENTED')) throw new Error('不实施行不安排修复验收');
  if (legacyResults) {
    if (!Array.isArray(legacyResults) || legacyResults.length!==view.projectedRows.length) throw new Error('旧逐行输入与当前分组覆盖不一致');
    const byId=new Map(legacyResults.map(row=>[row.rowId,row]));
    if (byId.size!==legacyResults.length) throw new Error('旧逐行输入包含重复行');
    for (const row of view.projectedRows) {
      const supplied = byId.get(row.rowId);
      for (const key of ['评估结论','处理结论','处理说明','后续事项']) {
        if (supplied && key === '评估结论' && supplied[key] === undefined) continue;
        if (!supplied || !matchesUpgradeResult(key, supplied[key], row[key]))
          throw new Error(`旧逐行输入与当前分组冲突：${row.rowId} ${key}`);
      }
    }
  }
  const target=output ?? view.progress.value.delivery?.adaptedCsv ?? participant.outputLayout.adaptedCsv;
  const summary = await writeReport(runDirectory,path.dirname(target));
  const rows = summary.rows.filter(row => row.sourceId === sourceId);
  const acceptance = acceptanceCounts(runtimeRowStatuses(summary, sourceId, selected));
  const details = `原始${source.rows.length}行，选中${selected.length}行；完整实测${rows.filter(r => r.coverage === 'COMPLETE').length}行，`
    + `修改后功能通过${rows.filter(r => r.after.functional === 'PASS').length}行，功能失败${rows.filter(r => r.after.functional === 'FAIL').length}行；`
    + (summary.mode === 'COMPARE' ? `有效对比${rows.filter(r => r.compared).length}行；${summary.comparisonBasis?.reason ?? ''}` : '仅修改后验证；')
    + `行级验收通过${acceptance.passed}行、失败${acceptance.failed}行、未验证${acceptance.unverified}行`;
  await recordVerification({...options,value:{kind:'runtime',record:path.join(path.resolve(runDirectory),'audit.json'),sourceId,rowIds:selected,name:'设备运行',details,
    ...(plan.spec.smoke?{purpose:'SMOKE'}:{})}});
  const current=await readTaskView(participant,'upgrade',{strict:true});
  return { ...await writeProjectCsv(current,{output:target}), acceptance };
}
