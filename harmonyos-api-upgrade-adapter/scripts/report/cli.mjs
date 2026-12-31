#!/usr/bin/env node
import { readTask } from '../shared/platform/task-context.mjs';
import { verifyDelivery } from '../csv/delivery.mjs';
import { importUsage, importSession } from './usage.mjs';
import { readFile } from 'node:fs/promises';
import { booleanArg, parseArgs, requireString } from '../shared/format/args.mjs';
import { isMainModule } from '../shared/platform/entrypoint.mjs';
import { renderReport } from './render.mjs';
import { prepareReport } from './prepare.mjs';
import { startReportPreview } from './preview.mjs';
import path from 'node:path';
import { sha256 } from '../shared/io/fs-utils.mjs';

const usage = 'refresh-usage --task <taskFile> [--session-id <主会话ID> | --child-session-id <子会话ID>] [--session <导出JSON>] [--with-children] [--ranges <阶段数组JSON>] [--cutoff <截止时间>]\nusage --task <taskFile> --input <绑定的事件或会话配置JSON>\nrender --task <taskFile> --mode upgrade|deprecated [--output <HTML>] [--session-id <主会话ID> | --child-session-id <子会话ID>] [--with-children]\npreview --task <taskFile> --html <实际交付HTML>\n同一次任务读取共同生成 CSV 与 HTML，无需报告 JSON。\n兼容旧调用：prepare --task <taskFile> --mode upgrade|deprecated --output <旧报告JSON>；render 可继续传 --data，但不得覆盖当前权威数据。';
export async function main(argv) {
  if (!argv.length || ['help', '--help', '-h'].includes(argv[0])) return { usage };
  if (!['render', 'prepare', 'preview','usage','refresh-usage'].includes(argv[0])) throw new Error('未知报告命令');
  const args = parseArgs(argv.slice(1));
  const session=async taskFile=>{
    const task=await readTask(taskFile);
    const file=args.session===undefined?undefined:requireString(args,'session');
    const ranges=args.ranges===undefined?undefined:JSON.parse(await readFile(requireString(args,'ranges'),'utf8'));
    if(ranges!==undefined && !Array.isArray(ranges)) throw new Error('阶段范围应为数组');
    const id=args['session-id']!==undefined ? requireString(args,'session-id') : task.openCodeSessionId;
    const childSessionId=args['child-session-id']!==undefined ? requireString(args,'child-session-id')
      : id ? undefined : task.openCodeChildSessionId;
    if (!id && !childSessionId) throw new Error('缺少已绑定的会话或 --session-id / --child-session-id');
    return importSession(taskFile,file,id,args.cutoff,
      {childSessionId,withChildren:booleanArg(args['with-children'],Boolean(task.openCodeSessionId || childSessionId)),ranges,live:argv[0]==='render'});
  };
  if (argv[0]==='refresh-usage') {
    const taskFile=requireString(args,'task'),task=await readTask(taskFile);
    const usage=await session(taskFile);
    const reports=[];
    for(const mode of new Set(task.participants.map(p=>p.mode))) {
      const rendered=await renderReport({taskFile,mode,refreshUsage:false});
      for(const p of task.participants.filter(p=>p.mode===mode)) {
        await verifyDelivery({taskFile,projectPath:p.projectRoot,projectKey:p.projectKey,mode,report:rendered.output});
      }
      reports.push(rendered.output);
    }
    return {usage,reports};
  }
  if (argv[0] === 'usage') return importUsage(requireString(args,'task'),requireString(args,'input'));
  if (argv[0] === 'preview') {
    const { url, expiresInSeconds } = await startReportPreview({ taskFile: requireString(args, 'task'), html: requireString(args, 'html') });
    return { url, expiresInSeconds };
  }
  if (argv[0] === 'prepare') return prepareReport({ taskFile: requireString(args, 'task'), mode: requireString(args, 'mode'), output: requireString(args, 'output') });
  const bind=['session-id','child-session-id','session','ranges','with-children','cutoff'].some(k=>args[k]!==undefined);
  let usageUnavailable=false;
  if (bind) {
    try { await session(requireString(args,'task')); }
    catch(error) {
      if (error.code!=='USAGE_UNAVAILABLE') throw error;
      usageUnavailable=true;
    }
  }
  const file=args.data===undefined?null:path.resolve(requireString(args,'data')), bytes=file?await readFile(file):null;
  return renderReport({ refreshUsage:!bind, usageUnavailable, taskFile: requireString(args, 'task'), mode: requireString(args, 'mode'),
    data: bytes?JSON.parse(bytes.toString('utf8').replace(/^\ufeff/, '')):null, dataSnapshot:bytes?{file,hash:sha256(bytes)}:null,
    output: args.output === undefined ? null : requireString(args, 'output') });
}
if (isMainModule(import.meta.url)) main(process.argv.slice(2)).then(result => console.log(JSON.stringify({ ok: true, result }, null, 2)))
  .catch(error => { console.error(error.message); process.exitCode = 1; });
