import path from 'node:path';
import { readFile, readdir } from 'node:fs/promises';
import { inside } from '../runtime/io.mjs';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { readProgress } from '../shared/platform/group-results.mjs';
import { relativePathInside, samePath, normalizeComparablePath } from '../shared/platform/paths.mjs';

// Costs include superseded attempts. Acceptance still uses only registered proofs.
export async function collectUsageEvidence(task, add, files) {
  for (const participant of task.participants) {
    const {projectKey, outputLayout:layout} = participant;
    for (const attempt of participant.attempts ?? []) {
      if (attempt.origin === 'SCANNER' && ['FAILED','SUCCEEDED'].includes(attempt.status))
        add('task',projectKey,['scan',attempt.batchId],attempt.createdAt,attempt.completedAt);
    }
    if (!layout?.evidenceDirectory) continue;
    const root = layout.evidenceDirectory;
    const progress = (await readProgress(layout.progressPath)).value;
    const registered = new Map();
    const candidates = new Set();

    // Never follow a link out of the evidence tree or walk arbitrary project files.
    async function entries(dir) {
      try {
        if (dir !== root) await inside(root,path.relative(root,dir));
        return (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name));
      } catch (e) {
        if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return [];
        throw e;
      }
    }
    async function receipt(base,file,accept) {
      const relative = relativePathInside(base,file);
      if (!relative) return;
      let raw, value;
      try {
        raw = await readFile(await inside(base,relative));
        value = JSON.parse(raw);
      } catch { return; }
      const hash = sha256(raw);
      if (accept(value,hash)) files.push({file,hash});
    }

    for (const ref of progress?.verificationSources ?? []) {
      if (ref.kind !== 'build' || !ref.sha256 || !ref.record) continue;
      const file = path.resolve(layout.deliveryDirectory,ref.record);
      if (!relativePathInside(task.taskDirectory,file)) continue;
      registered.set(normalizeComparablePath(file),ref.sha256);
      candidates.add(file);
    }
    // Builds use builds/<phase>/build-*/receipt.json or builds/build-*/receipt.json.
    const builds = path.join(root,'builds');
    for (const phase of await entries(builds)) {
      if (!phase.isDirectory()) continue;
      const dir = path.join(builds,phase.name);
      if (phase.name.startsWith('build-')) candidates.add(path.join(dir,'receipt.json'));
      else for (const child of await entries(dir)) {
        if (child.isDirectory() && child.name.startsWith('build-'))
          candidates.add(path.join(dir,child.name,'receipt.json'));
      }
    }
    for (const file of candidates) {
      const expected = registered.get(normalizeComparablePath(file));
      await receipt(expected ? task.taskDirectory : root,file,(r,hash)=>{
        if (expected ? hash !== expected :
          (!r.status || r.status === 'RUNNING' || !r.receiptPath || !samePath(r.receiptPath,file) ||
           (participant.projectRoot && (!r.cwd || !samePath(r.cwd,participant.projectRoot))))) return false;
        return add('task',projectKey,['build',hash],r.createdAt,r.completedAt);
      });
    }
    if (participant.mode !== 'upgrade') continue;
    // Preparation directories can be renamed on recovery. Inspect only the
    // known runs/<runId> structure, including trials and unregistered retries.
    for (const child of await entries(root)) {
      if (!child.isDirectory() || child.name === 'builds') continue;
      const dir = path.join(root,child.name);
      const runs = path.join(dir,'runs');
      const attempts = await entries(runs);
      if (attempts.length || /^runtime(?:[-_.]|$)/i.test(child.name)) {
        for (const f of await entries(dir)) {
          if (!f.isFile() || !/preflight.*\.json$/i.test(f.name)) continue;
          await receipt(root,path.join(dir,f.name),(r,hash)=>
            ['READY','BLOCKED'].includes(r.status) && Array.isArray(r.checks) &&
            add('test',projectKey,['preflight',hash],r.startedAt,r.finishedAt));
        }
      }
      for (const run of attempts) {
        if (!run.isDirectory()) continue;
        const runDir = path.join(runs,run.name);
        const execution = (folder,trial) => receipt(root,path.join(folder,'execution.json'),r=>{
          if (r.runId !== run.name || !['BLOCKED','FINISHED'].includes(r.status) ||
              Boolean(trial) !== (r.mode === 'TRIAL')) return false;
          return add('test',projectKey,['run',projectKey,r.runId,trial],r.startedAt,r.finishedAt);
        });
        await execution(runDir);
        const trials = path.join(runDir,'trials');
        for (const trial of await entries(trials)) {
          if (trial.isDirectory()) await execution(path.join(trials,trial.name),trial.name);
        }
      }
    }
  }
}
