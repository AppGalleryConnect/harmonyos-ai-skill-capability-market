import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { archivePackage, freezeRun, verifyRun } from '../../runtime/runs.mjs';
import { executeRun } from '../../runtime/execute.mjs';
import { checkScripts } from '../../runtime/check-scripts.mjs';
import { auditRun } from '../../runtime/report.mjs';
import { judgmentTemplate, submitJudgments } from '../../runtime/judgments.mjs';
import { requireCaptureReview, requireVisualReviews } from '../../runtime/visual-review.mjs';
import { fixture, caseSnapshot } from './fixtures/runtime/plan.mjs';
import { hap } from './fixtures/runtime/hap.mjs';
import { runProcess } from '../platform/process.mjs';
import { sha256 } from '../io/fs-utils.mjs';
import { auditPages } from '../../runtime/page-audit.mjs';

const python = process.env.RUNTIME_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
async function setup(t, configure = () => {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'runtime flow 中文 '));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'Page.ets'), artifact = path.join(root, 'app.hap'), log = path.join(root, 'build.log');
  await writeFile(source, 'source'); await writeFile(artifact, hap(26)); await writeFile(log, 'build');
  const packagesDirectory = path.join(root, 'packages'), plan = fixture();
  const info = { product: 'default', module: 'entry', package: 'example.app', ability: 'Ability', target: '26', compatible: '22',
    sourceDescription: 'fake driver fixture', inputs: [source], artifacts: [{ path: artifact, signed: false }],
    build: { command: 'fixture', cwd: root, log, exitCode: 0 } };
  await archivePackage(packagesDirectory, 'before', { ...info, phase: 'before', original: true });
  await archivePackage(packagesDirectory, 'after', { ...info, phase: 'after', original: false });
  plan.cases.cases.push({ ...structuredClone(plan.cases.cases[0]), id: 'C2' });
  configure(plan);
  const run = await freezeRun(root, plan, { packagesDirectory, mode: 'COMPARE', device: { serial: 'FAKE', api: '26', kind: 'emulator', instance: 'fake' },
    python, hdc: 'fake-hdc', scripts: { C1: caseSnapshot, C2: caseSnapshot } });
  return { root, run, plan };
}
function fakeInvoke(onCase = () => {}) {
  return async (command, args, options) => {
    if (command === python && args.includes('run')) {
      const request = JSON.parse(await readFile(args.at(-1), 'utf8'));
      const now = Date.now() / 1000;
      const failure = await onCase(request, options);
      if (failure?.process) return failure.process;
      await writeFile(path.join(request.output, 'result.json'), JSON.stringify({ runId: request.runId, phase: request.phase, caseId: request.case.id,
        attempt: 1, scriptSha256: request.scriptSha256, status: failure?.reason ? 'BLOCKED' : 'EXECUTED', reason: failure?.reason ?? '',
        startedAt: now, finishedAt: Date.now() / 1000, dataState: { actual: {}, expected: {}, verifiedAt: now },
        observations: failure?.observations ?? [{ assertionId: 'A1', actual: '1234', expected: '1234', status: 'PASS' }], captures: failure?.captures ?? [],
        ...(failure?.branches ? { branches: failure.branches } : {}) }));
    }
    const packageInfo = { name: 'example.app', versionCode: 1, applicationInfo: { apiTargetVersion: 26, apiCompatibleVersion: 22 }, hapModuleInfos: [{ name: 'entry', mainElementName: 'Ability' }] };
    return { exitCode: 0, stderr: '', stdout: args.includes('targets') ? 'FAKE' : args.includes('get') ? '26' : args.includes('dump') ? JSON.stringify(packageInfo) : 'install bundle successfully' };
  };
}

test('单例试跑隔离正式执行与验收，支持after定位调通且不覆盖旧记录', async t => {
  const { run } = await setup(t), invoke = fakeInvoke();
  const trial = await executeRun(run, { python, hdc: 'fake-hdc', invoke, trial: { phase: 'after', caseId: 'C2' } });
  assert.equal(trial.acceptance, false); assert.equal(trial.mode, 'TRIAL');
  assert.deepEqual(Object.keys(trial.phases), ['after']); assert.deepEqual(Object.keys(trial.phases.after.cases), ['C2']);
  assert.equal((await readdir(run)).includes('execution.json'), false);
  assert.equal((await auditRun(run, { invoke })).counts.compared, 0);
  assert.equal((await executeRun(run, { python, hdc: 'fake-hdc', invoke })).status, 'FINISHED');
  const original = await readFile(path.join(run, 'execution.json'), 'utf8');
  await executeRun(run, { python, hdc: 'fake-hdc', invoke, trial: { phase: 'before', caseId: 'C1' } });
  assert.equal(await readFile(path.join(run, 'execution.json'), 'utf8'), original);
  await assert.rejects(executeRun(run, { python, hdc: 'fake-hdc', invoke }), /EEXIST/);
});

test('新双阶段运行只有同一冻结run的两阶段试跑完成才放行', async t => {
  const { run } = await setup(t);
  const manifestFile = path.join(run, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
  const updated = JSON.stringify({ ...manifest, requirePairedTrial: true });
  await writeFile(manifestFile, updated);
  await writeFile(path.join(run, 'manifest-digest.json'), JSON.stringify({ sha256: sha256(updated) }));
  const options = { python, hdc: 'fake-hdc', invoke: fakeInvoke() };
  await assert.rejects(executeRun(run, options), /--phase both/);
  const trial = { phase: 'both', caseId: 'C1' };
  const failed = await executeRun(run, { ...options, trial, invoke: fakeInvoke(() => ({ reason: '起始页未定位' })) });
  assert.equal(failed.status, 'BLOCKED');
  assert.deepEqual(Object.keys(failed.phases), ['before']);
  await assert.rejects(executeRun(run, options), /--phase both/);
  const verified = await executeRun(run, { ...options, trial });
  assert.equal(verified.pairedTrial, 'READY');
  assert.deepEqual(Object.keys(verified.phases), ['before', 'after']);
  assert.equal((await executeRun(run, options)).status, 'FINISHED');
});

test('用例完成事件保留试跑失败的实际值、断言身份及进程耗时', async t => {
  const { run } = await setup(t), events = [];
  const observation = { assertionId: 'A1', expected: '字体大小', actual: '存储已添加', status: 'FAIL' };
  const invoke = fakeInvoke(() => ({ observations: [observation] }));
  const trial = await executeRun(run, { python, hdc: 'fake-hdc', trial: { phase: 'after', caseId: 'C1' },
    invoke: async (...args) => ({ ...await invoke(...args), durationMs: 1234 }),
    onProgress: event => events.push(event) });
  assert.equal(trial.failedAssertions, 1);
  assert.equal(trial.acceptance, false);
  const end = events.find(e => e.type === 'case-end');
  assert.equal(end.status, 'EXECUTED');
  assert.equal(end.durationMs, 1234);
  assert.equal(end.failedAssertions, 1);
  assert.equal(end.failures[0].assertionId, 'A1');
  assert.equal(end.failures[0].expected, '字体大小');
  assert.equal(end.failures[0].actual, '存储已添加');
  assert.ok(Date.parse(trial.finishedAt) >= Date.parse(trial.startedAt));
});

test('同一启动锚点连续阻塞两例后不启动后续阶段，保留已尝试分支', async t => {
  const { run } = await setup(t);
  const result = await executeRun(run, { python, hdc: 'fake-hdc', invoke: fakeInvoke(() => ({
    branches: [{ id: 'B1', status: 'BLOCKED', failureStage: 'start-anchor', reason: '定位目标必须唯一可见，实际2' }]
  })) });
  assert.equal(result.status, 'BLOCKED');
  assert.match(result.reason, /共用起始锚点/);
  assert.equal(result.blockedBranches, 2);
  assert.equal(result.completedBranches, 0);
  assert.deepEqual(Object.keys(result.phases), ['before']);
});

test('锁屏和进程无进展立即停止，普通定位阻断保留独立用例并明确计数', async t => {
  for (const kind of ['locked', 'timeout', 'locator']) {
    const { run } = await setup(t); let calls = 0;
    const result = await executeRun(run, { python, hdc: 'fake-hdc', invoke: fakeInvoke((request, options) => {
      calls++; assert.equal(options.detached, true); assert.ok(options.idleTimeoutMs <= 60_000);
      if (calls > 1) return;
      return kind === 'timeout' ? { process: { timedOut: true, errorCode: 'PROCESS_IDLE_TIMEOUT', exitCode: null } }
        : { reason: kind === 'locked' ? 'Error Code:10106102 The device screen is locked during the application launch' : 'AmbiguousTargetError' };
    }) });
    assert.equal(result.status, kind === 'locator' ? 'FINISHED' : 'BLOCKED');
    assert.equal(calls, kind === 'locator' ? 4 : 1);
    if (kind === 'locator') assert.equal(result.blockedCases, 1);
  }
});

test('用例预检查在设备与freeze前拒绝常量状态，合法观测可用本机Python独立检查', async t => {
  const { root, plan } = await setup(t); await mkdir(path.join(root, 'scripts'));
  await writeFile(path.join(root, 'plan.json'), JSON.stringify(plan));
  for (const c of plan.cases.cases) await writeFile(path.join(root, 'scripts', c.id + '.json'), caseSnapshot);
  assert.equal((await checkScripts(root, python)).cases, 2);
  const program = JSON.parse(caseSnapshot); program.verify_preconditions[0].args = ['CLEARED_NOT_LOGIN'];
  await writeFile(path.join(root, 'scripts', 'C1.json'), JSON.stringify(program));
  await assert.rejects(checkScripts(root, python), /设备观测/);
});

test('报告解码始终使用冻结解释器，并保留具体依赖错误', async t => {
  const { run } = await setup(t, p => { p.cases.cases[0].capturePoints = [{ id: 'P', assertionIds: ['A1'] }]; });
  const image = Buffer.from('synthetic image for injected decoder'), tree = Buffer.from('{}');
  await executeRun(run, { python, hdc: 'fake-hdc', invoke: fakeInvoke(async request => {
    if (request.case.id !== 'C1') return;
    await writeFile(path.join(request.output, 'P.jpeg'), image); await writeFile(path.join(request.output, 'P.json'), tree);
    return { captures: [{ captureId: 'P', caseId: 'C1', runId: request.runId, phase: request.phase, attempt: 1,
      screenshot: 'P.jpeg', layoutTree: 'P.json', screenshotSha256: sha256(image), layoutSha256: sha256(tree), time: Date.now() / 1000 }] };
  }) });
  const { manifest } = await verifyRun(run), calls = [];
  const audit = await auditRun(run, { invoke: async (cmd, args) => {
    calls.push({ cmd, args }); return { exitCode: 1, stderr: "ModuleNotFoundError: No module named 'PIL'" };
  } });
  assert.equal(calls.length, 2); assert.ok(calls.every(c => c.cmd === manifest.python && c.args.includes('image')));
  assert.ok(audit.problems.some(p => p.includes(python) && p.includes('ModuleNotFoundError')));
  assert.equal(audit.acceptance.status, 'UNVERIFIED');
});

test('逐图审阅绑定实际图片及布局，漏图、重复、过期、无观察内容不得通过', () => {
  const capture = { captureId: 'target', screenshotSha256: 'image', layoutSha256: 'tree', time: (Date.now() - 1000) / 1000 };
  const review = { ...capture, phase: 'after', caseId: 'C', status: 'REVIEWED', reviewedAt: new Date().toISOString(), imageObservation: '目标弹窗中显示名称校验提示', layoutObservation: '目标弹窗节点与提示文案匹配' };
  const judgments = { reviewer: 'host', reviews: [review] };
  assert.doesNotThrow(() => requireCaptureReview(judgments, 'after', 'C', capture));
  for (const mutate of [j => j.reviews.pop(), j => j.reviews.push(review), j => { j.reviews[0].status = 'UNVERIFIED'; },
    j => { j.reviews[0].screenshotSha256 = 'old'; }, j => { j.reviews[0].layoutObservation = ''; }, j => { j.reviews[0].reviewedAt = '2000-01-01'; }]) {
    const invalid = structuredClone(judgments); mutate(invalid);
    assert.throws(() => requireCaptureReview(invalid, 'after', 'C', capture));
  }
  const c = { id: 'C', capturePoints: [{ id: 'target', assertionIds: ['V'] }] };
  assert.throws(() => requireVisualReviews(judgments, 'after', c, [capture], { valid: true, captures: [capture] }, { id: 'V' }), /before/);
  const template = judgmentTemplate({ runId: 'R', mode: 'AFTER_ONLY', hashes: { 'inputs/plan.json': 'hash' } },
    { cases: { cases: [{ ...c, assertions: [{ id: 'V', kind: 'visual' }] }] } }, { phases: { after: { C: { captures: [capture] } } } });
  assert.equal(template.checks[0].status, 'UNVERIFIED'); assert.equal(template.reviews[0].status, 'UNVERIFIED');
  assert.equal(template.reviews[0].reviewedAt, null);
});

test('页面不能以抽样审阅覆盖全部前后图片，补齐逐图记录后才接受SAME', () => {
  const ref = { sourceId: 'app', rowId: 'row' }, c = { id: 'page', type: 'page', routeId: 'home',
    capturePoints: [{ id: 'target', region: 'target' }] };
  const plan = { routeMap: { routes: [{ id: 'home', targetPage: 'Index', rowRefs: [ref], pageCompareRowRefs: [ref], steps: [] }] },
    cases: { cases: [c] }, spec: {} };
  const captures = phase => [{ captureId: 'target', screenshotSha256: phase, layoutSha256: phase + '-tree', time: (Date.now() - 1000) / 1000 }];
  const phases = Object.fromEntries(['before', 'after'].map(phase => [phase, { page: { valid: true, dataVerified: true, captures: captures(phase) } }]));
  const evidence = ['before', 'after'].map(phase => ({ ...phases[phase].page.captures[0], phase, caseId: 'page', targetFullyVisible: true }));
  const judgments = { reviewer: 'host', pageChecks: [{ caseId: 'page', targetPage: 'Index', rowRefs: [ref], difference: 'SAME', reason: '目标位置与提示一致', evidence }],
    reviews: evidence.map(e => ({ ...e, status: 'REVIEWED', reviewedAt: new Date().toISOString(), imageObservation: '实际目标弹窗完整', layoutObservation: '对应弹窗节点可见' })) };
  const audit = () => auditPages(plan, phases, 'COMPARE', judgments, [], { requireReviews: true })[0].difference;
  assert.equal(audit(), 'SAME');
  const perImage = structuredClone(judgments);
  perImage.schemaVersion = 2;
  for (const item of perImage.pageChecks[0].evidence) delete item.targetFullyVisible;
  assert.equal(auditPages(plan, phases, 'COMPARE', perImage, [])[0].difference, 'SAME');
  perImage.reviews[1].targetFullyVisible = false;
  perImage.pageChecks[0].targetFullyVisible = true;
  const blocked = auditPages(plan, phases, 'COMPARE', perImage, [])[0];
  assert.equal(blocked.difference, 'UNVERIFIED');
  assert.match(blocked.reason, /after\/page\/target.*reviews/);
  judgments.reviews.pop(); assert.equal(audit(), 'UNVERIFIED');
});

test('同一分支页面判定须明确确认各阶段判据，才写入对应行级视觉结论', () => {
  const ref = { sourceId: 'app', rowId: 'row' };
  const point = { id: 'target', branchId: 'B1', region: 'target', assertionIds: ['V1'] };
  const c = { id: 'C', type: 'page', combined: true, pageJudgmentVersion: 2, routeId: 'home',
    branches: [{ id: 'B1' }], capturePoints: [point],
    assertions: [{ kind: 'visual', id: 'V1', branchId: 'B1', rowRefs: [ref], allowedDifferenceIds: ['approved'] }] };
  const plan = { routeMap: { routes: [{ id: 'home', targetPage: 'Index', rowRefs: [ref], pageCompareRowRefs: [ref], steps: [] }] },
    cases: { cases: [c] }, spec: { smoke: { semanticBaselineRequired: true }, allowedChanges: [{ id: 'approved', rowRefs: [ref] }] } };
  const attempts = ['before', 'after'].map(phase => ({ phase, caseId: 'C', captureId: 'target', screenshotSha256: phase,
    layoutSha256: phase + '-tree', time: (Date.now() - 1000) / 1000 }));
  const checks = attempts.map(({ phase }) => ({ phase, caseId: 'C', assertionId: 'V1', status: 'UNVERIFIED', difference: 'UNVERIFIED' }));
  const page = { caseId: 'C', branchId: 'B1', targetPage: 'Index', rowRefs: [ref], difference: 'SAME',
    reason: '各阶段均满足已冻结的阴影判据', evidence: attempts };
  const review = { schemaVersion: 2, reviewer: 'host', checks, pageChecks: [page],
    reviews: attempts.map(cp => ({ ...cp, status: 'REVIEWED', reviewedAt: new Date().toISOString(),
      imageObservation: '目标按钮完整入镜', layoutObservation: '按钮位于食材弹层数字键盘', targetFullyVisible: true })) };
  const run = () => {
    const phases = Object.fromEntries(attempts.map(cp => [cp.phase,
      { C: { valid: true, branches: { B1: { valid: true } }, captures: [cp], visuals: {} } }]));
    const [result] = auditPages(plan, phases, 'COMPARE', review, []);
    return { result, before: phases.before.C.visuals.V1, after: phases.after.C.visuals.V1 };
  };
  assert.equal(run().before, undefined);
  page.stageExpectationsMet = true;
  assert.equal(run().before.status, 'PASS');
  assert.equal(run().after.difference, 'SAME');
  page.difference = 'EXPECTED_CHANGE';
  page.allowedDifferenceIds = ['approved'];
  assert.equal(run().after.difference, 'ALLOWED_CHANGE');
  c.assertions[0].allowedDifferenceIds = [];
  assert.equal(run().result.difference, 'UNVERIFIED');
  c.assertions[0].allowedDifferenceIds = ['approved'];
  review.reviews[1].targetFullyVisible = false;
  assert.equal(run().after, undefined);
  review.reviews[1].targetFullyVisible = true;
  checks[1].status = 'FAIL';
  assert.match(run().result.reason, /阶段视觉断言与合并判定矛盾/);
});

test('提交视觉审阅拒绝混用页面差异枚举以及未验证状态搭配已判定差异', async t => {
  const { run, root } = await setup(t);
  const { manifest } = await verifyRun(run);
  const file = path.join(root, 'filled-judgments.json');
  const check = { phase: 'after', caseId: 'C1', assertionId: 'V1', status: 'UNVERIFIED', difference: 'SAME' };
  const input = { schemaVersion: 2, runId: manifest.runId, planSha256: manifest.hashes['inputs/plan.json'],
    reviews: [], checks: [check], pageChecks: [] };
  await writeFile(file, JSON.stringify(input));
  await assert.rejects(submitJudgments(run, file), /未验证的阶段断言不能填写已判定的差异/);
  check.difference = 'EXPECTED_CHANGE';
  await writeFile(file, JSON.stringify(input));
  await assert.rejects(submitJudgments(run, file), /阶段差异使用/);
  assert.equal((await readdir(run)).includes('judgments.json'), false);
});

test('进程无输出触发空闲截止，持续实际进展会续期', async () => {
  const silent = await runProcess(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { idleTimeoutMs: 1000, timeoutMs: 5000, detached: true });
  assert.equal(silent.errorCode, 'PROCESS_IDLE_TIMEOUT'); assert.equal(silent.timedOut, true);
  const active = await runProcess(process.execPath, ['-e', 'let i=0;const t=setInterval(()=>{console.log(++i);if(i===8)clearInterval(t)},200)'], { idleTimeoutMs: 1000, timeoutMs: 5000, detached: true });
  assert.equal(active.exitCode, 0); assert.equal(active.timedOut, false);
});
