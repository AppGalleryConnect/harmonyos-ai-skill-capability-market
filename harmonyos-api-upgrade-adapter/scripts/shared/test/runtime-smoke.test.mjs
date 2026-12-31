import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { archivePackage, freezeRun, verifyRun } from '../../runtime/runs.mjs';
import { preflight } from '../../runtime/preflight.mjs';
import { executeRun } from '../../runtime/execute.mjs';
import { prepareRegression } from '../../runtime/regression.mjs';
import { auditRun } from '../../runtime/report.mjs';
import { validatePlan } from '../../runtime/contracts.mjs';
import { fixture, caseSnapshot } from './fixtures/runtime/plan.mjs';
import { hap } from './fixtures/runtime/hap.mjs';

async function setup(t, target = 26) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'smoke 中文 '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'page.ets'), artifact = path.join(dir, 'entry.hap'), log = path.join(dir, 'build.log');
  await writeFile(source, 'before-source'); await writeFile(artifact, hap(target)); await writeFile(log, 'real build log');
  const packagesDirectory = path.join(dir, 'packages');
  const info = { phase: 'before', original: true, product: 'default', module: 'entry', package: 'example.app', ability: 'Ability',
    target: String(target), compatible: '22', sourceDescription: 'source baseline', inputs: [source],
    artifacts: [{ path: artifact, signed: false }], build: { command: 'hvigorw assembleApp', cwd: dir, log, exitCode: 0 } };
  const config = { mode: 'COMPARE', packagesDirectory, device: { serial: 'SERIAL', api: '26', kind: 'emulator', instance: 'API26' },
    python: 'python3', hdc: 'hdc' };
  return { dir, source, artifact, packagesDirectory, info, config };
}

test('失败归档不占用阶段路径，成功归档保存原源码副本且不覆盖旧基线', async t => {
  const f = await setup(t);
  await assert.rejects(archivePackage(f.packagesDirectory, 'before', { ...f.info, target: '未显式设置' }), /Unsupported/);
  assert.deepEqual(await readdir(f.packagesDirectory), []);
  const pkg = await archivePackage(f.packagesDirectory, 'before', f.info);
  await writeFile(f.source, 'changed-source');
  assert.equal(await readFile(path.join(f.packagesDirectory, pkg.inputs[0].snapshot), 'utf8'), 'before-source');
  await assert.rejects(archivePackage(f.packagesDirectory, 'before', f.info), /已存在/);
  assert.equal(await readFile(path.join(f.packagesDirectory, pkg.inputs[0].snapshot), 'utf8'), 'before-source');
});

test('并发归档只有一个发布者，失败发布不清理另一方证据', async t => {
  const f = await setup(t);
  const results = await Promise.allSettled([archivePackage(f.packagesDirectory, 'before', f.info), archivePackage(f.packagesDirectory, 'before', f.info)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.ok((await readdir(f.packagesDirectory)).includes('before'));
  assert.equal(JSON.parse(await readFile(path.join(f.packagesDirectory, 'before', 'package.json'), 'utf8')).target, '26');
});

test('预检先发现签名或离线条件，不安装依赖/应用、不启动Python长等待', async t => {
  const f = await setup(t); await archivePackage(f.packagesDirectory, 'before', f.info);
  let calls = 0;
  const blocked = await preflight({ ...f.config, phases: ['before'], device: { ...f.config.device, kind: 'physical' } }, { invoke: async () => { calls++; } });
  assert.equal(blocked.stage, 'packages'); assert.match(blocked.reason, /签名/); assert.equal(calls, 0);
  const offline = await preflight(f.config, { invoke: async () => { calls++; return { exitCode: 0, stdout: '', stderr: '' }; } });
  assert.equal(offline.stage, 'packages'); // after has not been built yet; caller must select phases explicitly.
  const device = await preflight({ ...f.config, phases: ['before'] }, { invoke: async () => ({ exitCode: 0, stdout: '', stderr: '' }) });
  assert.equal(device.stage, 'device'); assert.match(device.reason, /不在线/);
});

test('显式Driver探测单次有界执行，设备API不匹配时不探测Python', async () => {
  const config = { python: 'existing-python', hdc: 'existing-hdc', device: { serial: 'S', api: '26', kind: 'emulator' }, probe: true };
  const calls = [];
  const invoke = async (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    return { exitCode: 0, stderr: '', stdout: args.includes('targets') ? 'S' : args.includes('get') ? '26' : '{"hypium":"6.1.0.210"}' };
  };
  assert.equal((await preflight(config, { invoke })).status, 'READY');
  assert.equal(calls.length, 4); assert.ok(calls.every(c => c.opts.timeoutMs === 60_000));
  assert.deepEqual(calls.find(c => c.args.includes('probe')).args.slice(-2), ['--hdc', config.hdc]);
  assert.equal(calls.some(c => c.args.includes('install')), false);
  calls.length = 0;
  assert.equal((await preflight({ ...config, device: { ...config.device, api: '25' } }, { invoke })).stage, 'device');
  assert.equal(calls.length, 2);
});

test('同target阶段明确标为修复对比，冻结原始源码并在安装前拒绝真机unsigned', async t => {
  const f = await setup(t); await archivePackage(f.packagesDirectory, 'before', f.info);
  await writeFile(f.source, 'after-source');
  await archivePackage(f.packagesDirectory, 'after', { ...f.info, phase: 'after', original: false });
  const root = await freezeRun(f.dir, fixture(), { ...f.config, scripts: { C1: caseSnapshot }, runId: 'same-target', device: { ...f.config.device, kind: 'physical' } });
  const { manifest } = await verifyRun(root);
  assert.equal(manifest.comparisonBasis.kind, 'SAME_TARGET_REPAIR');
  assert.equal(await readFile(path.join(root, manifest.packages.before.inputs[0].snapshot), 'utf8'), 'before-source');
  let invoked = false;
  assert.equal((await executeRun(root, { python: 'python3', invoke: async () => { invoked = true; } })).status, 'BLOCKED');
  assert.equal(invoked, false);
  assert.equal((await auditRun(root)).comparisonBasis.kind, 'SAME_TARGET_REPAIR');
});

test('全量功能模式不能以纯页面图替代功能断言，缺观测出口必须具名', () => {
  const p = fixture(); p.spec.requireFunctionalCoverage = true;
  const c = p.cases.cases[0]; c.assertions[0].kind = 'visual'; c.capturePoints = [{ id: 'screen', assertionIds: ['A1'] }];
  assert.throws(() => validatePlan(p), /功能断言/);
  p.spec.gaps.push({ kind: 'functional', pointId: p.spec.points[0].id, rowRefs: p.spec.points[0].rowRefs, reason: '无业务可观察出口' });
  assert.equal(validatePlan(p).selectedRows, 2);
});

test('复验新建run，保留before和原始预期，共享行分支展开，不复制旧证据', async t => {
  const f = await setup(t); await archivePackage(f.packagesDirectory, 'before', f.info);
  await archivePackage(f.packagesDirectory, 'after', { ...f.info, phase: 'after', original: false });
  const plan = fixture();
  plan.cases.cases.push({ ...structuredClone(plan.cases.cases[0]), id: 'C2' });
  const root = await freezeRun(f.dir, plan, { ...f.config, scripts: { C1: caseSnapshot, C2: caseSnapshot }, runId: 'old' });
  await mkdir(path.join(root, 'old-evidence')); await writeFile(path.join(root, 'old-evidence', 'screen.jpeg'), 'old');
  const result = await prepareRegression(root, { ...f.config, caseIds: ['C1'], runId: 'new' }, f.dir);
  assert.deepEqual(result.expandedCaseIds, ['C2']);
  const next = await verifyRun(result.runDirectory);
  assert.deepEqual(next.plan.cases, plan.cases);
  assert.deepEqual(next.manifest.packages.before.artifacts.map(a => a.sha256), (await verifyRun(root)).manifest.packages.before.artifacts.map(a => a.sha256));
  assert.equal((await readdir(result.runDirectory)).includes('old-evidence'), false);
  assert.equal((await readdir(result.runDirectory)).includes('execution.json'), false);
  assert.equal(await readFile(path.join(root, 'old-evidence', 'screen.jpeg'), 'utf8'), 'old');
  await assert.rejects(prepareRegression(root, { ...f.config, caseIds: ['missing'] }, f.dir), /未知/);
});

test('未配置 target 的 before 从实测主包取得 API，保持源码配置不变', async t => {
  const { captureInputBasis } = await import('../platform/input-basis.mjs');
  const { fingerprint } = await import('../../runtime/io.mjs');
  const f = await setup(t);
  const profile = path.join(f.dir, 'build-profile.json5');
  const receipt = path.join(f.dir, 'receipt.json');
  const artifact = f.info.artifacts[0].path;
  await writeFile(artifact, hap(260001026, { 'pack.info': JSON.stringify({ summary: { modules: [
    { distro: { moduleName: 'entry' }, apiVersion: { target: 26, compatible: 22 } }] } }) }));
  f.info.inputs.push(profile);
  f.info.build.receipt = receipt;
  f.info.target = 'FROM_PACKAGE';
  for (const targetSdkVersion of ['22', undefined]) {
    await writeFile(profile, JSON.stringify({ app: { products: [{ name: 'default', targetSdkVersion }] } }));
    const inputBasis = await captureInputBasis(f.info.inputs, path.join(f.dir, 'snapshots', targetSdkVersion ?? 'implicit'));
    await writeFile(receipt, JSON.stringify({ cwd: f.dir, status: 'BUILD_SUCCEEDED', inputBasis, install: { status: 'SKIPPED' },
      build: { status: 'SUCCEEDED', exitCode: 0 }, artifacts: [{ file: await realpath(artifact), hash: await fingerprint(artifact) }] }));
    const archive = archivePackage(f.packagesDirectory, 'before', f.info);
    if (targetSdkVersion) await assert.rejects(archive, /未显式配置/);
    else {
      const pkg = await archive;
      assert.equal(pkg.target, '26');
      assert.equal(pkg.targetSource, 'pack.info');
      assert.equal(pkg.rawIdentity.target, 260001026);
      const after = { ...f.info, phase: 'after', original: false };
      await assert.rejects(archivePackage(f.packagesDirectory, 'after', { ...after, target: '26.0.0' }), /包内完整 target/);
      const patched = await archivePackage(f.packagesDirectory, 'after', { ...after, target: '26.0.1' });
      assert.equal(patched.rawIdentity.target, pkg.rawIdentity.target);
    }
  }
});
