import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { normalizeComparablePath, portablePath } from '../shared/platform/paths.mjs';
import { identifier, requireValue, textValue } from './contracts.mjs';
import { inside, readJson } from './io.mjs';

export async function readJobs(file) {
  const { jobs } = await readJson(file);
  requireValue(Array.isArray(jobs) && jobs.length, '缺少 jobs 分片清单');
  const ids = new Set(), paths = new Set();
  const kind = jobs[0].routes ? 'routes' : 'cases';
  return jobs.map(job => {
    const id = identifier(job.id);
    requireValue(!ids.has(id.toLowerCase()), `重复子任务 ${id}`);
    ids.add(id.toLowerCase());
    const fields = kind === 'routes' ? ['routes'] : ['cases', 'spec'];
    requireValue(textValue(job[kind]) && Object.keys(job).every(key => key === 'id' || fields.includes(key)),
      `${id} 需同批提交 routes 或 cases 及可选 spec`);
    const files = [];
    for (const field of fields) {
      if (!Object.hasOwn(job, field)) continue;
      requireValue(textValue(job[field]) && !path.win32.isAbsolute(job[field]), `${id} 缺少相对文件名 ${field}`);
      const name = portablePath(job[field]);
      const identity = normalizeComparablePath(path.resolve(path.dirname(file), name));
      requireValue(!paths.has(identity), `子任务输出重复 ${name}`);
      paths.add(identity);
      files.push({ field, name });
    }
    return { id, kind, root: path.dirname(path.resolve(file)), files };
  });
}

async function inspectFile(root, { name, field }) {
  const file = await inside(root, name);
  let bytes;
  try { bytes = await readFile(file); }
  catch (error) {
    if (error.code === 'ENOENT') return { name, field, status: 'MISSING' };
    throw error;
  }
  const digest = sha256(bytes);
  let data;
  try { data = JSON.parse(bytes.toString('utf8')); }
  catch { return { name, field, digest, status: 'INVALID_JSON' }; }
  const items = field === 'cases' && Array.isArray(data) ? data : data?.[field];
  const complete = field === 'spec' ? Array.isArray(data?.pointUpdates) || Array.isArray(data?.allowedChanges)
    : Array.isArray(items) && items.every(item => textValue(item?.id)) &&
      (items.length > 0 || field === 'routes' && data?.pageGaps?.length > 0);
  return { name, field, digest, status: complete ? 'PRESENT' : 'INCOMPLETE', data };
}

export async function inspectJobs(jobs) {
  return Promise.all(jobs.map(async job => {
    const files = await Promise.all(job.files.map(file => inspectFile(job.root, file)));
    const complete = files.every(file => file.status === 'PRESENT');
    return { id: job.id, complete, files };
  }));
}

// A host task can outlive this process. Only the host owns cancellation and reassignment.
export async function watchParts(file, { idleMs = 180000, timeoutMs = 900000, pollMs = 5000,
  once = false, now = () => performance.now(), sleep = delay, onProgress = () => {} } = {}) {
  const jobs = await readJobs(file);
  const started = now(), state = new Map();
  for (;;) {
    const snapshot = await inspectJobs(jobs);
    const time = now(), elapsedMs = Math.round(time - started);
    let changed = false;
    const progress = snapshot.map(({ id, complete, files }) => {
      const signature = files.map(f => f.digest ?? f.status).join('/');
      if (state.get(id)?.signature !== signature) {
        state.set(id, { signature, since: time });
        changed = true;
      }
      const idle = Math.round(time - state.get(id).since);
      return { id, complete, idleMs: idle, files: files.map(({ name, status }) => ({ name, status })) };
    });
    const pending = progress.filter(job => !job.complete);
    const stalled = pending.filter(job => job.idleMs >= idleMs).map(job => job.id);
    const result = { elapsedMs, jobs: progress, stalled };
    if (!pending.length) return { status: 'FILES_PRESENT', ...result };
    if (elapsedMs >= timeoutMs) return { status: 'TIMEOUT', ...result };
    if (stalled.length) return { status: 'STALLED', ...result };
    if (once) return { status: 'PENDING', ...result };
    if (changed) onProgress(result);
    const nextIdle = Math.min(...pending.map(job => idleMs - job.idleMs));
    await sleep(Math.min(pollMs, timeoutMs - elapsedMs, nextIdle));
  }
}
