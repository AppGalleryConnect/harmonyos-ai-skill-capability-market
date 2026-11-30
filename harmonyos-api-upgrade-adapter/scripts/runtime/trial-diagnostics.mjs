import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { sha256 } from '../shared/io/fs-utils.mjs';
import { identifier, requireValue } from './contracts.mjs';
import { fingerprint, inside, readJson } from './io.mjs';
import { portablePath, samePath } from '../shared/platform/paths.mjs';

export async function readTrialDiagnostic(root, file, receipt, manifest, testCase, branchId, phase) {
  const caseId = testCase.id;
  const entry = receipt.phases?.[phase]?.cases[caseId];
  const outcome = entry?.trialBranches?.[branchId];
  if (outcome?.status !== 'UNVERIFIED') return null;
  const result = { caseId, branchId, phase, reason: outcome.reason, captures: [] };
  const directory = path.join(path.dirname(file), phase, 'cases', caseId, 'attempts', '1');
  try {
    const dir = await inside(root, portablePath(entry.directory));
    requireValue(samePath(dir, directory), '试跑目录与回执不一致');
    const worker = await readJson(await inside(dir, 'result.json'));
    const scriptSha256 = manifest.hashes[path.join('scripts', caseId + '.json')];
    requireValue(worker.runId === manifest.runId && worker.phase === phase && worker.caseId === caseId &&
      worker.attempt === 1 && scriptSha256 && worker.scriptSha256 === scriptSha256, '诊断回执身份不符');
    const branch = worker.branches?.find(b => b.id === branchId && b.status === 'BLOCKED');
    if (!branch) return result;
    result.failureStage = branch.failureStage;
    result.routeSteps = branch.routeSteps;
    result.totalSteps = testCase.branches.find(b => b.id === branchId).navigation.length;
    const overview = (worker.captures ?? []).filter(cp => testCase.capturePoints.some(point =>
      point.id === cp.captureId && point.branchId === branchId && point.region === 'overview'));
    for (const [kind, capture] of [...overview.map(cp => ['overview', cp]), ['failure', branch.failureCapture]]) {
      if (!capture) continue;
      try {
        requireValue(capture.runId === worker.runId && capture.caseId === caseId && capture.branchId === branchId &&
          capture.phase === phase && capture.attempt === worker.attempt && capture.time >= branch.startedAt &&
          capture.time <= branch.finishedAt, '诊断截图归属或时间错误');
        const screenshot = await inside(dir, portablePath(capture.screenshot));
        const layoutTree = await inside(dir, portablePath(capture.layoutTree));
        requireValue(['.jpeg', '.png'].includes(path.extname(screenshot)) && path.extname(layoutTree) === '.json',
          '试跑诊断文件类型错误');
        requireValue(await fingerprint(screenshot) === capture.screenshotSha256 &&
          await fingerprint(layoutTree) === capture.layoutSha256, '试跑诊断文件哈希不一致');
        result.captures.push({ ...capture, kind, screenshot, layoutTree });
      } catch (error) {
        result.evidenceIssue = error.message;
      }
    }
  } catch (error) {
    result.evidenceIssue = error.message;
  }
  return result;
}

export async function storeTrialDiagnostic(diagnostic, folder, save, sourceRoot) {
  const captures = [];
  for (const capture of diagnostic.captures) {
    const base = path.join(folder, identifier(diagnostic.caseId), identifier(diagnostic.branchId),
      identifier(capture.kind), identifier(capture.captureId));
    const screenshot = base + path.extname(capture.screenshot), layoutTree = base + '.json';
    const read = async file => readFile(sourceRoot ? await inside(sourceRoot, portablePath(file)) : file);
    const [image, tree] = await Promise.all([read(capture.screenshot), read(capture.layoutTree)]);
    requireValue(sha256(image) === capture.screenshotSha256 && sha256(tree) === capture.layoutSha256, '试跑诊断在归档期间发生变化');
    await save(screenshot, image);
    await save(layoutTree, tree);
    captures.push({ ...capture, screenshot, layoutTree });
  }
  return { ...diagnostic, captures };
}
