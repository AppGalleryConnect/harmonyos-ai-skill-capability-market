import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { normalizeComparablePath, portablePath, relativePathInside } from '../shared/platform/paths.mjs';
import { requireValue } from './contracts.mjs';
import { blockedDiagnostic, caseDiagnostics } from './diagnostics.mjs';
import { inside } from './io.mjs';
import { readSealedRunManifest } from './runs.mjs';

export const reportPackageIdentity = pkg => [pkg.package, pkg.ability, pkg.product, pkg.module, pkg.rawIdentity,
  pkg.artifacts.map(artifact => artifact.sha256).sort()];

async function readBoundJson(root, name, expected, failure) {
  const bytes = await readFile(await inside(root, name));
  requireValue(sha256(bytes) === expected, failure);
  return JSON.parse(bytes);
}

async function historyIssues(root, execution) {
  const issues = new Map();
  for (const event of execution.events ?? []) {
    let entries;
    if (event.type === 'case-end') {
      const { phase, caseId, status } = event;
      const record = execution.phases?.[phase]?.cases?.[caseId];
      entries = event.diagnostics ?? caseDiagnostics(execution, { phase, caseId,
        record: { ...record, status, branches: (event.blocked ?? []).map(item => ({ ...item, id: item.branchId, status: 'BLOCKED' })) },
        observations: (event.failures ?? []).map(item => ({ ...item, status: 'FAIL' })),
      });
    } else if (event.type === 'blocked') {
      entries = [event.diagnostic ?? blockedDiagnostic(execution, event)];
    } else continue;
    for (const issue of entries) if (issue?.issueId) issues.set(issue.issueId, issue);
  }
  return Promise.all([...issues.values()].map(async item => {
    const evidence = item.evidence && await inside(root, item.evidence).catch(() => null);
    return { ...item, evidence: evidence ? item.evidence : 'execution.json' };
  }));
}

export async function readRetryHistory(evidenceDirectory, runs, knownHistory = []) {
  const starters = runs.filter(run => run.audit.retryFrom && run.manifest.formalOnly && run.manifest.mode === 'COMPARE');
  if (!starters.length) return [];
  const key = file => realpath(file).then(normalizeComparablePath, () => normalizeComparablePath(file));
  const shown = new Set(await Promise.all([...runs, ...knownHistory.filter(item => item.audit)].map(run => key(run.root))));
  const history = [], errors = new Set();
  for (const { root: from, manifest: current, reference, plan, audit } of starters) {
    const visited = new Set([await key(from)]);
    const currentSource = plan.sources.find(source => source.sourceId === reference.sourceId);
    let link = audit.retryFrom;
    while (link) {
      try {
        requireValue(typeof link.directory === 'string' && path.isAbsolute(link.directory), '复验目录无效');
        const relative = relativePathInside(evidenceDirectory, link.directory);
        requireValue(relative, '复验目录不在任务证据范围内');
        const root = await inside(evidenceDirectory, relative), identity = await key(root);
        requireValue(!visited.has(identity), '复验来源出现循环');
        visited.add(identity);
        const execution = await readBoundJson(root, 'execution.json', link.executionSha256, '原执行回执 SHA-256 不符');
        const manifest = await readSealedRunManifest(root);
        requireValue(link.runId === manifest.runId && link.runId === execution.runId && !execution.trial &&
          manifest.directExecution && manifest.mode === 'COMPARE' && execution.mode === 'COMPARE' &&
          ['FINISHED', 'BLOCKED'].includes(execution.status), '复验来源的运行身份或终态不符');
        const baseline = current.hashes[current.independentBaseline];
        requireValue(baseline && baseline === manifest.hashes[manifest.independentBaseline] &&
          isDeepStrictEqual(current.device, manifest.device) &&
          ['before', 'after'].every(phase => current.packages[phase] && manifest.packages[phase] &&
            isDeepStrictEqual(reportPackageIdentity(current.packages[phase]), reportPackageIdentity(manifest.packages[phase]))),
        '复验来源的冻结基线、设备或阶段包不符');
        const planName = path.join('inputs', 'plan.json');
        const frozen = await readBoundJson(root, planName, manifest.hashes[portablePath(planName)], '原运行冻结计划 SHA-256 不符');
        requireValue(currentSource && frozen.sources.some(source =>
          source.sourceId === currentSource.sourceId && source.sha256 === currentSource.sha256), '复验来源的扫描来源不符');
        if (!shown.has(identity)) {
          const { runId, status, finishedAt, completedBranches, attemptedBranches, blockedBranches } = execution;
          history.push({ root, trace: { runId, status, finishedAt, completedBranches, attemptedBranches,
            blockedBranches, issues: await historyIssues(root, execution) }, disposition: '复验来源（历史诊断）' });
          shown.add(identity);
        }
        link = execution.retryFrom;
      } catch (error) {
        const { runId } = link;
        const disposition = `复验历史证据不可用：${error.code === 'ENOENT' ? '归档或回执缺失' : error.message}`;
        const key = JSON.stringify([runId, disposition]);
        if (!errors.has(key)) history.push({ runId, disposition });
        errors.add(key);
        break;
      }
    }
  }
  return history;
}
