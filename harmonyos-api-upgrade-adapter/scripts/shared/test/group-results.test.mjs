import test from 'node:test';
import { allowedActions } from '../platform/assessment-source.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, link, symlink, unlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { initTask, importTaskCsv, beginTaskScan, completeTaskScan, readTask } from '../platform/task-context.mjs';
import { taskPageBinding } from '../../runtime/page-scope.mjs';
import { UPGRADE_HEADERS, DEPRECATED_HEADERS, stringifyCsv, parseCsv } from '../format/csv.mjs';
import { prepareProjectGroups, validateProjectGroups } from '../platform/group-results.mjs';
import { main as csv } from '../../csv/cli.mjs';
import { lookupCases } from '../../cases/lookup.mjs';
import { prepareReport } from '../../report/prepare.mjs';
import { renderReport } from '../../report/render.mjs';
import { main as reportCli } from '../../report/cli.mjs';
import { createSource } from '../../runtime/contracts.mjs';
import { prepareSmokeScope, taskSmokeBinding, recordImplementationBaseline, verifySmokeScope } from '../../runtime/smoke-scope.mjs';
import { sha256 } from '../io/fs-utils.mjs';

async function setup(t, mode = 'upgrade', count = 5, rows = null, findings = null) {
  const root = await mkdtemp(path.join(os.tmpdir(), '逐行判断 中文 # &-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'app');
  await mkdir(path.join(project, 'entry', 'src', 'main'), { recursive: true });
  await writeFile(path.join(project, 'build-profile.json5'), '{modules:[{name:"entry",srcPath:"entry"}]}');
  await writeFile(path.join(project, 'entry', 'src', 'main', 'module.json5'), '{module:{type:"entry"}}');
  await writeFile(path.join(project, 'entry', 'src', 'A.ets'), 'source');
  const task = await initTask(root, { projects: [project], mode });
  const raw = Buffer.from(stringifyCsv(mode === 'upgrade' ? UPGRADE_HEADERS : [...DEPRECATED_HEADERS, 'Rule ID'],
    rows ?? Array.from({ length: count }, (_, i) => ({ 'Code Location': `entry/src/A.ets:${i + 1}`, Title: '实际变更', 'Rule ID': 'CH1', 'Changed in SDK': '26.0.0(26) Beta1' }))));
  const input = path.join(root, 'input.csv'); await writeFile(input, raw);
  const evidenceFiles = [];
  if (findings) {
    evidenceFiles.push(path.join(root, 'scan.json'));
    await writeFile(evidenceFiles[0], JSON.stringify({ mode, findings }));
  }
  const { outputLayout: layout } = await importTaskCsv(task.taskFile, { mode, projectPath: project, inputCsv: input, evidenceFiles });
  return { root, project, task, layout, raw, mode };
}
async function prepared(t, mode = 'upgrade', count = 5, rows = null, findings = null) {
  const f = await setup(t, mode, count, rows, findings);
  const result = await prepareProjectGroups({ taskFile: f.task.taskFile, projectPath: f.project, mode });
  const progress = JSON.parse(await readFile(f.layout.progressPath, 'utf8'));
  const groupPath = progress.groups[0] ? path.join(f.layout.deliveryDirectory, progress.groups[0].record) : null;
  return { ...f, result, progress, groupPath };
}

test('validate limits progress recovery advice to malformed progress files', async t => {
  const { task, project, mode, layout, groupPath } = await prepared(t);
  const validate = () => csv(['validate', '--task', task.taskFile, '--project', project, '--mode', mode, '--summary']);
  const original = await readFile(layout.progressPath);
  for (const [content, category] of [['{"a":1},}', /不是合法 JSON/], ['[]', /根节点必须为 JSON 对象/]]) {
    await writeFile(layout.progressPath, content);
    await assert.rejects(validate(), error => {
      assert.ok(error.message.includes(layout.progressPath));
      assert.match(error.message, category);
      assert.match(error.message, /不要重新初始化/);
      return true;
    });
  }
  await writeFile(layout.progressPath, original);
  await writeFile(groupPath, '{"a":1},}');
  await assert.rejects(validate(), error => {
    assert.ok(error.message.includes(groupPath));
    assert.ok(error.cause instanceof SyntaxError);
    assert.doesNotMatch(error.message, /进度文件|重新初始化/);
    return true;
  });
});

const usb = { Title: 'SendPipeRequest和SendPipeRequestWithAshmem传入错误参数时，返回值由USB_DDK_SUCCESS变更为USB_DDK_INVALID_PARAMETER',
  'Changed in SDK': '6.0.0(20) Beta1', 'Code Location': 'entry/src/A.ets:1', 'Rule ID': '336' };
const ability = { Title: 'AbilityDelegator.startAbility()接口错误码变更',
  'Changed in SDK': '6.0.0(20) Beta1', 'Code Location': 'entry/src/A.ets:2', 'Rule ID': '284' };

for (const mode of ['upgrade', 'deprecated']) test(`${mode} keeps failed scopes but selects the only published baseline`, async t => {
  const { root, project, raw } = await setup(t, mode, 1);
  const { taskFile } = await initTask(root, { projects: [project], mode });
  const args = ['--task', taskFile, '--project', project, '--mode', mode];
  const failed = await beginTaskScan(taskFile, { mode, projectPath: project });
  await completeTaskScan(taskFile, failed.batchId, { error: Object.assign(new Error('native'), { code: 'NATIVE_CONTEXT_STALE' }) });
  await assert.rejects(csv(['prepare', ...args]), e => e.code === 'TASK_BASELINE_REQUIRED'
    && e.details.candidates[0].error.code === 'NATIVE_CONTEXT_STALE');
  const retry = await importTaskCsv(taskFile, { mode, projectPath: project, scanModules: ['entry'], inputCsv: path.join(root, 'input.csv') });
  const prepared = await csv(['prepare', ...args]);
  assert.equal(prepared.projectKey, retry.projectKey);
  assert.notEqual(retry.projectKey, failed.projectKey);
  assert.equal((await csv(['inspect', ...args, '--summary'])).projectKey, retry.projectKey);
  await assert.rejects(csv(['prepare', ...args, '--project-key', failed.projectKey]), { code: 'TASK_BASELINE_REQUIRED' });
  assert.deepEqual((await readTask(taskFile)).participants.map(p => p.status), ['SCAN_FAILED', 'IMPORTED']);
  assert.deepEqual(await readFile(retry.outputCsv), raw);
  await assert.rejects(readFile(failed.progressPath), { code: 'ENOENT' });
  const report = await renderReport({ taskFile, mode });
  assert.equal(report.rowCount, 1);
  assert.deepEqual(report.pending.map(item => item.projectKey), [failed.projectKey, retry.projectKey]);
  assert.match(await readFile(report.output, 'utf8'), mode === 'deprecated' ? /扫描失败/ : /SCAN_FAILED/);
});

test('project keys disambiguate a running scope and two completed scopes without redirecting writes', async t => {
  const f = await prepared(t, 'upgrade', 1);
  const { taskFile } = f.task;
  const args = ['--task', taskFile, '--project', f.project, '--mode', f.mode];
  const second = await beginTaskScan(taskFile, { mode: f.mode, projectPath: f.project, scanModules: ['entry'] });
  const firstKey = f.layout.projectKey;
  const pick = ['--project-key', second.projectKey];
  await assert.rejects(csv(['prepare', ...args]), { code: 'TASK_PROJECT_AMBIGUOUS' });
  assert.equal((await csv(['inspect', ...args, '--project-key', firstKey])).projectKey, firstKey);
  await mkdir(path.dirname(second.workRawCsv), { recursive: true });
  await writeFile(second.workRawCsv, stringifyCsv(UPGRADE_HEADERS, [usb, usb]));
  await completeTaskScan(taskFile, second.batchId);
  await assert.rejects(csv(['validate', ...args]), e => e.code === 'TASK_PROJECT_AMBIGUOUS'
    && e.details.candidates.map(p => p.projectKey).join() === [firstKey, second.projectKey].join());
  await assert.rejects(csv(['prepare', ...args, '--project-key', 'unknown']), { code: 'TASK_PROJECT_NOT_REGISTERED' });
  await assert.rejects(csv(['prepare', ...args, ...pick, ...pick]), /project-key/);
  await assert.rejects(csv(['inspect', '--scan', f.layout.rawCsv, '--project', f.project, '--mode', f.mode, ...pick]), /--task/);
  await assert.rejects(csv(['prepare', '--task', taskFile, '--project', f.root, '--mode', f.mode, ...pick]), { code: 'TASK_PROJECT_NOT_REGISTERED' });
  await assert.rejects(csv(['prepare', '--task', taskFile, '--project', f.project, '--mode', 'deprecated', ...pick]), { code: 'TASK_PROJECT_NOT_REGISTERED' });
  const original = await readFile(f.layout.progressPath);
  assert.equal((await csv(['prepare', ...args, ...pick])).rowCount, 2);
  assert.equal((await csv(['validate', ...args, ...pick])).rowCount, 2);
  await csv(['prefilter-assessment', ...args, ...pick]);
  await csv(['prepare-assessment', ...args, ...pick]);
  await csv(['write', ...args, ...pick]);
  assert.equal(parseCsv(await readFile(second.adaptedCsv, 'utf8')).rows.length, 2);
  await assert.rejects(readFile(f.layout.adaptedCsv), { code: 'ENOENT' });
  const source = createSource(await readFile(second.rawCsv), 'second', []);
  const binding = await taskPageBinding(source, { taskFile, projectPath: f.project, projectKey: second.projectKey });
  assert.equal(binding.projectKey, second.projectKey);
  assert.deepEqual(await taskPageBinding(source, binding), binding);
  assert.deepEqual(await readFile(f.layout.progressPath), original);
});

test('prefilter omits only confirmed groups from dispatch and keeps model assessment available', async t => {
  const f = await prepared(t, 'upgrade', 0, [usb, usb, { ...ability, 'Changed in SDK': '6.0.0(20)' }]);
  const args = ['--task', f.task.taskFile, '--project', f.project, '--mode', f.mode];
  const run = () => csv(['prefilter-assessment', ...args]);
  const [done, todo] = f.result.groups.map(group => group.id);
  const receipt = await run();
  assert.deepEqual(receipt, { projectKey: 'app', rowCount: 3, assessmentGroupIds: [todo], skippedGroupIds: [done], skippedRowCount: 2 });
  assert.deepEqual(await run(), receipt);
  const ins = await csv(['inspect', ...args, '--summary']);
  assert.deepEqual(ins.groups.map(group => group.assessmentSkipped ?? false), [true, false]);
  const draft = path.join(f.root, 'draft.json');
  await assert.rejects(csv(['draft-assessment', ...args, '--group', done, '--output', draft]), /changelog.*无需适配/);
  assert.equal((await csv(['draft-assessment', ...args, '--group', todo, '--output', draft])).rowCount, 1);
  const result = await csv(['write', ...args]);
  const rows = parseCsv(await readFile(result.output, 'utf8')).rows;
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map(row => row['评估结论']), ['评估待定', '无需适配', '无需适配']);
  assert.deepEqual(rows[1], rows[2]);
  assert.deepEqual(await readFile(f.layout.rawCsv), f.raw);
});

test('prepare-assessment reuses interrupted drafts and reports file conflicts by group', async t => {
  const regular = ['A', 'B', 'C'].map((id, i) => ({ ...ability, 'Rule ID': id, Title: `待评估条目 ${id}`,
    'Code Location': `entry/src/A.ets:${i + 2}` }));
  const f = await prepared(t, 'upgrade', 0, [usb, ...regular]);
  const args = ['--task', f.task.taskFile, '--project', f.project, '--mode', f.mode];
  const prepare = (...groups) => csv(['prepare-assessment', ...args, ...groups.flatMap(id => ['--group', id])]);
  const [skipped, first, second, third] = f.result.groups.map(group => group.id);
  await csv(['prefilter-assessment', ...args]);
  const directory = path.join(f.layout.internalDirectory, f.mode, 'app', 'assessment');
  const originalInput = path.join(directory, `${first}-input.json`);
  const originalDraft = path.join(directory, `${first}-draft.json`);
  await csv(['inspect', ...args, '--group', first, '--output', originalInput]);
  await csv(['draft-assessment', ...args, '--group', first, '--output', originalDraft]);
  const draft = JSON.parse(await readFile(originalDraft, 'utf8'));
  Object.assign(draft.items[0], { category: '无需适配', outcome: 'NO_CHANGE', reason: '已核对项目调用条件' });
  const savedDraft = JSON.stringify(draft);
  await writeFile(originalDraft, savedDraft);
  await assert.rejects(prepare(first, first), /未知或重复分组/);
  const output = path.join(directory,'分组 回执.json');
  const resumed = await csv(['prepare-assessment', ...args, '--receipt-output', output]);
  const receipt = JSON.parse(await readFile(output, 'utf8'));
  assert.equal(receipt.ok, true);
  assert.deepEqual(receipt.result.groups.map(g => g.titles), regular.map(row => [row.Title]));
  await assert.rejects(csv(['prepare-assessment', ...args, '--receipt-output', output]), /回执输出已存在/);
  assert.deepEqual(resumed.groups.map(group => [group.groupId, group.status]),
    [[first, 'READY_TO_IMPORT'], [second, 'NEEDS_ASSESSMENT'], [third, 'NEEDS_ASSESSMENT']]);
  assert.deepEqual(resumed.tasks, [{ groupIds: [second, third].sort(), rowCount: 2 }]);
  assert.deepEqual(resumed.coverage, { totalRows: 4, skippedRows: 1, importedRows: 0,
    remainingRows: 3, remainingGroupIds: [first, second, third], complete: false });
  assert.deepEqual(resumed.blocked, []);
  assert.equal(resumed.groups[0].inputFile, originalInput);
  assert.equal(resumed.groups[0].draftFile, originalDraft);
  assert.equal(await readFile(originalDraft, 'utf8'), savedDraft);
  assert.equal((await prepare(skipped)).groups.length, 0);
  await csv(['check-assessment', ...args, '--group', first, '--input', originalDraft]);
  await csv(['import-assessment', ...args, '--group', first, '--input', originalDraft]);
  const partial = await prepare(first);
  assert.equal(partial.groups.length, 0);
  assert.deepEqual(partial.tasks, []);
  assert.deepEqual(partial.coverage, { totalRows: 4, skippedRows: 1, importedRows: 1,
    remainingRows: 2, remainingGroupIds: [second, third], complete: false });
  const secondDraft = resumed.groups[1].draftFile;
  const originalSource = path.join(f.project, 'entry', 'src', 'A.ets');
  await unlink(secondDraft);
  await link(originalSource, secondDraft);
  const retry = await prepare();
  assert.deepEqual(retry.groups.map(group => group.groupId), [third]);
  assert.deepEqual(retry.tasks, [{ groupIds: [third], rowCount: 1 }]);
  assert.deepEqual(retry.coverage, partial.coverage);
  assert.deepEqual(retry.blocked.map(group => group.groupId), [second]);
  assert.match(retry.blocked[0].message, /独立的普通文件/);
  assert.equal(await readFile(originalSource, 'utf8'), 'source');
  assert.deepEqual(await readFile(f.layout.rawCsv), f.raw);
});

test('all marked rows retain HTML and delivery identity and may be selected for device verification', async t => {
  const f = await prepared(t, 'upgrade', 0, [usb, ability, usb]);
  const args = ['--task', f.task.taskFile, '--project', f.project, '--mode', f.mode];
  const receipt = await csv(['prefilter-assessment', ...args]);
  assert.deepEqual(receipt.assessmentGroupIds, []);
  assert.equal(receipt.skippedRowCount, 3);
  const preparedGroups = await csv(['prepare-assessment', ...args]);
  assert.deepEqual(preparedGroups.tasks, []);
  assert.equal(preparedGroups.coverage.complete, true);
  const dir = path.join(f.root, 'runtime');
  await mkdir(dir);
  const source = createSource(f.raw, 'app', 'all');
  await writeFile(path.join(dir, 'sources.json'), JSON.stringify([source]));
  const options = { sourceId: 'app', taskFile: f.task.taskFile, projectPath: f.project };
  await assert.rejects(prepareSmokeScope(dir, options, { mode: 'AFTER_ONLY', scope:'IMPLEMENTATION',
    selection:source.rows.map(r=>r.rowId), answer:'实施修改行',source:'conversation:1' }),/有效批准集合/);
  const report = await reportCli(['render', '--task', f.task.taskFile, '--mode', f.mode]);
  const html = await readFile(report.output, 'utf8');
  assert.match(html, /依据 changelog 标记直接登记为无需适配/);
  assert.doesNotMatch(html, /缺口与下一步|未提供，需补充依据/);
  assert.equal((html.match(/data-row-id=/g) ?? []).length, 3);
  const verified = await csv(['verify', ...args]);
  assert.equal(verified.changelogAssessmentRows, 3);
  assert.equal(verified.unverifiedAssessmentRows, 0);
  assert.equal(verified.rowCount, 3);
});

test('旧标题按同版本 Rule ID 找回官方方案和案例，版本或身份冲突时不套用', async t => {
  const row = { ...ability, Title: 'ExtensionComponent获焦能力变更', 'Rule ID': 'CH2026031800777', 'Changed in SDK': '26.0.0 Beta1' };
  const f = await prepared(t, 'upgrade', 0, [row, { ...row, 'Changed in SDK': '26.0.0 Beta2' },
    { ...row, Title: 'EmbeddedComponent获焦能力变更', 'Rule ID': 'CH2026032801249' }]);
  const args = ['--task', f.task.taskFile, '--project', f.project, '--mode', f.mode];
  await csv(['prefilter-assessment', ...args]);
  const { groups } = await csv(['prepare-assessment', ...args]);
  assert.deepEqual(groups.map(g => g.prefilterStatus), ['CHECKED', 'UNRESOLVED', 'UNRESOLVED']);
  assert.equal(groups[0].solutionSource.adaptationSolutionCategory, 'CLEAR_FIX');
  const { results } = await lookupCases([groups[0]], { taskFile: f.task.taskFile, cacheDir: f.root, call: async () => [] });
  assert.equal(results[0].query, 'EmbeddedComponent获焦能力变更');
  assert.equal(results[0].source, 'local');
  assert.deepEqual(await readFile(f.layout.rawCsv), f.raw);
});

test('one conflicting scan source keeps the entire group in normal assessment', async t => {
  const f = await prepared(t, 'upgrade', 0, [usb, usb, ability], [
    { ...usb, localReference: '336.md:11', 'Source Reference': '336.md:11' },
    { ...usb, localReference: '284.md:11', 'Source Reference': '284.md:11' },
    { ...ability, localReference: '284.md:11', 'Source Reference': '284.md:11' },
  ]);
  const result = await csv(['prefilter-assessment', '--task', f.task.taskFile, '--project', f.project, '--mode', f.mode]);
  assert.deepEqual(result.assessmentGroupIds, [f.result.groups[0].id]);
  assert.deepEqual(result.skippedGroupIds, [f.result.groups[1].id]);
  assert.equal(result.skippedRowCount, 1);
});

test('malformed, conflicting, ambiguous and out-of-root changelog sources keep their assessment groups', async t => {
  const f = await prepared(t, 'upgrade', 0, [ability]);
  const args = ['--task', f.task.taskFile, '--project', f.project, '--mode', f.mode];
  const source = new URL('../../../references/changelogs/', import.meta.url);
  const entries = JSON.parse(await readFile(new URL('changelogs-index.json', source), 'utf8')).documents;
  const entry = entries.find(item => item.changeId === '284');
  const markdown = (await readFile(new URL('284.md', source), 'utf8')).replace(/\r\n?/g, '\n');
  const root = path.join(f.root, 'references');
  await mkdir(root);
  const writeIndex = documents => writeFile(path.join(root, 'changelogs-index.json'), JSON.stringify({ schemaVersion: 2, documents }));
  const stays = async () => {
    const result = await csv(['prefilter-assessment', ...args, '--references', root]);
    assert.deepEqual(result.assessmentGroupIds, [f.result.groups[0].id]);
    assert.equal(result.skippedRowCount, 0);
  };
  for (const flag of ['noAdaptationRequired: "true"', 'noAdaptationRequired: false', 'noAdaptationRequired: true\nnoAdaptationRequired: false', '']) {
    const changed = markdown.replace('noAdaptationRequired: true', flag);
    await writeIndex([{ ...entry, sha256: sha256(changed) }]);
    await writeFile(path.join(root, entry.path), changed);
    await stays();
  }
  await writeFile(path.join(root, entry.path), markdown);
  await writeIndex([{ ...entry, noAdaptationRequired: 'true' }]);
  await stays();
  await writeIndex([entry, { ...entry, path: 'duplicate.md', entryKey: 'duplicate' }]);
  await stays();
  const outside = path.join(f.root, 'outside');
  await mkdir(outside);
  await writeFile(path.join(outside, entry.path), markdown);
  await symlink(outside, path.join(root, 'escape'), 'junction');
  await writeIndex([{ ...entry, path: 'escape/284.md' }]);
  await stays();
});
async function assess(f) {
  const group = JSON.parse(await readFile(f.groupPath, 'utf8'));
  group.files[0].outcome = 'MODIFIED'; // This aggregate must never become five modified rows.
  for (const [i, row] of group.rowResults.entries()) Object.assign(row, { category: i === 0 ? '可选适配' : '无需适配',
    outcome: i === 0 ? 'MODIFIED' : 'NO_CHANGE', reason: `逐行理由 ${i}`, changes: i === 0 ? ['只修改第一个调用'] : [], next: '' });
  await writeFile(f.groupPath, JSON.stringify(group));
  return group;
}

for (const mode of ['upgrade', 'deprecated']) test(`${mode}: scaffold, validate and project five calls with only one MODIFIED`, async t => {
  const f = await prepared(t, mode);
  const before = await readFile(f.groupPath);
  const defaultState = await validateProjectGroups({ taskFile: f.task.taskFile, projectPath: f.project, mode });
  assert.equal(defaultState.pendingCount, 5);
  await prepareProjectGroups({ taskFile: f.task.taskFile, projectPath: f.project, mode });
  assert.deepEqual(await readFile(f.groupPath), before);
  await assess(f);
  const ownedProgress = JSON.parse(await readFile(f.layout.progressPath, 'utf8'));
  ownedProgress.decisions = { repair: { answer: '原有批准记录' } };
  ownedProgress.verification = { compile: '原有验证事实', runtime: 'NOT_RUN' };
  await writeFile(f.layout.progressPath, JSON.stringify(ownedProgress));
  const written = await csv(['write', '--task', f.task.taskFile, '--project', f.project, '--mode', mode]);
  const rows = parseCsv(await readFile(written.output, 'utf8')).rows;
  assert.deepEqual(rows.map(r => r['处理结论']), mode === 'upgrade' ? ['已适配', ...Array(4).fill('无需适配')] : ['MODIFIED', ...Array(4).fill('NO_CHANGE')]);
  assert.deepEqual(await readFile(f.layout.rawCsv), f.raw);
  const output = path.join(f.root, 'report.json');
  await prepareReport({ taskFile: f.task.taskFile, mode, output });
  const data = JSON.parse(await readFile(output, 'utf8'));
  assert.ok(!Object.hasOwn(data.projects[0], 'rowClassifications'));
  const report = await renderReport({ taskFile: f.task.taskFile, mode, data });
  const html = await readFile(report.output, 'utf8');
  assert.equal((html.match(/data-row-id=/g) ?? []).length, 5);
  assert.equal((html.match(/<td>已适配<\/td>/g) ?? []).length, mode === 'upgrade' ? 1 : 0);
  const delivered = JSON.parse(await readFile(f.layout.progressPath, 'utf8'));
  assert.equal(delivered.delivery.report, report.output);
  assert.equal(delivered.delivery.reportSha256, report.sha256);
  assert.match(delivered.next, /报告已交付/);
  assert.deepEqual(delivered.decisions, ownedProgress.decisions);
  assert.deepEqual(delivered.verification, ownedProgress.verification);
  const retry = await renderReport({ taskFile: f.task.taskFile, mode, data });
  assert.equal(retry.sha256, report.sha256);
});

test('group diagnostics reject classification confusion, wrong membership, duplicates and missing rows', async t => {
  const f = await prepared(t); const group = await assess(f), original = structuredClone(group);
  const validate = () => validateProjectGroups({ taskFile: f.task.taskFile, projectPath: f.project, mode: 'upgrade' });
  for (const mutate of [g => { g.rowResults[0].category = '已适配'; }, g => g.rowResults.push(g.rowResults[0]),
    g => { g.rowResults[0].rowId = 'foreign:1'; }, g => { g.rowResults.pop(); },
    g => { g.rowClassifications = [{ category: '无需适配', rowIds: [g.rowResults[0].rowId] }]; },
    g => { g.identity.ruleOrSymbol = 'OTHER-CHANGE'; }, g => { g.rowResults[0] = null; }]) {
    const bad = structuredClone(original); mutate(bad); await writeFile(f.groupPath, JSON.stringify(bad));
    await assert.rejects(validate(), error => { assert.match(error.message, /app/); assert.match(error.message, /rowId|分类|逐行/); return true; });
  }
});

test('report rejects stale duplicate classification and stale CSV; pending delivery never claims verification', async t => {
  const f = await prepared(t); const group = await assess(f);
  await csv(['write', '--task', f.task.taskFile, '--project', f.project, '--mode', f.mode]);
  const output = path.join(f.root, 'report.json'); await prepareReport({ taskFile: f.task.taskFile, mode: f.mode, output });
  const data = JSON.parse(await readFile(output, 'utf8'));
  data.projects[0].rowClassifications = [{ category: '无需适配', rowIds: [group.rowResults[0].rowId] }];
  await assert.rejects(renderReport({ taskFile: f.task.taskFile, mode: f.mode, data }), /分类与分组冲突/);
  delete data.projects[0].rowClassifications;
  group.rowResults[1].outcome = 'PENDING'; group.rowResults[1].reason = ''; group.rowResults[1].category = '待分类';
  await writeFile(f.groupPath, JSON.stringify(group));
  await assert.rejects(renderReport({ taskFile: f.task.taskFile, mode: f.mode, data }), /CSV.*分组.*冲突/);
  await csv(['write', '--task', f.task.taskFile, '--project', f.project, '--mode', f.mode]);
  const report = await renderReport({ taskFile: f.task.taskFile, mode: f.mode, data });
  const progress = JSON.parse(await readFile(f.layout.progressPath, 'utf8'));
  assert.match(progress.next, /仍有待办/); assert.equal(progress.delivery.reportStatus, 'DELIVERED_WITH_GAPS');
  assert.equal(progress.verification, undefined);
  assert.ok(report.gapCount > 0);
});

test('an assessed row with explicit next steps keeps delivery pending', async t => {
  const f = await prepared(t); const group = await assess(f);
  group.rowResults[0].next = '待补充本任务已要求的验证';
  await writeFile(f.groupPath, JSON.stringify(group));
  await csv(['write', '--task', f.task.taskFile, '--project', f.project, '--mode', f.mode]);
  const output = path.join(f.root, 'report.json'); await prepareReport({ taskFile: f.task.taskFile, mode: f.mode, output });
  const report = await renderReport({ taskFile: f.task.taskFile, mode: f.mode, data: JSON.parse(await readFile(output, 'utf8')) });
  assert.ok(report.gapCount > 0);
  assert.match(JSON.parse(await readFile(f.layout.progressPath, 'utf8')).next, /仍有待办/);
});

test('zero-row scaffolds remain empty; JSON and symlink paths cannot overwrite unrelated files', async t => {
  const f = await prepared(t, 'upgrade', 0);
  assert.equal((await validateProjectGroups({ taskFile: f.task.taskFile, projectPath: f.project, mode: 'upgrade' })).rowCount, 0);
  assert.equal(f.progress.groups.length, 0);
  const other = path.join(f.root, 'outside'); await mkdir(other);
  const link = path.join(f.layout.deliveryDirectory, 'groups');
  await rm(link, { recursive: true, force: true });
  await symlink(other, link, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(prepareProjectGroups({ taskFile: f.task.taskFile, projectPath: f.project, mode: 'upgrade' }), /越界|越过/);
});

test('imported reduced deprecated CSV uses its registered companion JSON for identities', async t => {
  const f = await setup(t, 'deprecated');
  const rows = parseCsv(f.raw.toString()).rows;
  const input = path.join(f.root, 'compact.csv'), evidence = path.join(f.root, 'source.scan.json');
  await writeFile(input, stringifyCsv(DEPRECATED_HEADERS, rows));
  await writeFile(evidence, JSON.stringify({ mode: 'deprecated', findings: rows, actionGroups: rows.map(row => ({ occurrences: [row] })) }));
  const task = await initTask(f.root, { projects: [f.project], mode: 'deprecated' });
  const { outputLayout: layout } = await importTaskCsv(task.taskFile, { projectPath: f.project, mode: 'deprecated', inputCsv: input, evidenceFiles: [evidence] });
  const prepared = await prepareProjectGroups({ taskFile: task.taskFile, projectPath: f.project, mode: 'deprecated' });
  assert.equal(prepared.groups.length, 1);
  const group = JSON.parse(await readFile(path.join(layout.deliveryDirectory, prepared.groups[0].record), 'utf8'));
  assert.equal(group.identity.ruleOrSymbol, 'CH1'); assert.equal(group.rowResults.length, 5);
});

test('optional upgrade baseline and deprecated flow do not require a build receipt by default', async t => {
  for (const mode of ['deprecated', 'upgrade']) {
    const f = await prepared(t, mode);
    const output = path.join(f.root, 'report.json');
    await prepareReport({ taskFile: f.task.taskFile, mode, output });
    const report = await renderReport({ taskFile: f.task.taskFile, mode, data: JSON.parse(await readFile(output, 'utf8')) });
    // 废弃从进度引用回执，不能因未使用行为专用登记命令而推断「未执行编译构建」。
    if (mode === 'deprecated') {
      await assert.rejects(csv(['record-verification', '--task', f.task.taskFile, '--project', f.project, '--mode', mode, '--input', 'missing.json']), /仅支持upgrade/);
      await assert.rejects(csv(['record-build-analysis', '--task', f.task.taskFile, '--project', f.project, '--mode', mode, '--input', 'missing.json']), /仅支持upgrade/);
    }
    const html = await readFile(report.output, 'utf8');
    assert.doesNotMatch(html, /未执行编译构建：没有登记构建回执/);
    if (mode === 'upgrade') assert.match(html, /仅进行评估，未执行编译构建/);
    else assert.doesNotMatch(html, /未执行编译构建/);
  }
});

test('report prepare keeps a project with missing scan output visible as partial delivery', async t => {
  const f = await prepared(t);
  await rm(f.layout.rawCsv);
  const output = path.join(f.root, 'report.json');
  await prepareReport({ taskFile: f.task.taskFile, mode: f.mode, output });
  const report = await renderReport({ taskFile: f.task.taskFile, mode: f.mode, data: JSON.parse(await readFile(output, 'utf8')) });
  assert.ok(report.gapCount > 0);
  const html = await readFile(report.output, 'utf8');
  assert.match(html, /扫描调用数未知/); assert.match(html, /尚未取得原始扫描/);
});

test('publication conflict and failed progress writes preserve HTML and support an unchanged retry', async t => {
  const f = await prepared(t); await assess(f);
  await csv(['write', '--task', f.task.taskFile, '--project', f.project, '--mode', f.mode]);
  const output = path.join(f.root, 'report.json'); await prepareReport({ taskFile: f.task.taskFile, mode: f.mode, output });
  const data = JSON.parse(await readFile(output, 'utf8'));
  const args = { taskFile: f.task.taskFile, mode: f.mode, data, output: path.join(f.root, 'report.html') };
  await assert.rejects(renderReport(args, { now: () => new Date('2026-11-11T16:59:00Z'), beforePublish: async () => {
    const p = JSON.parse(await readFile(f.layout.progressPath, 'utf8')); p.userNote = '并发修改'; await writeFile(f.layout.progressPath, JSON.stringify(p));
  } }), /同步.*app|进度.*变化/);
  const preserved = await readFile(args.output, 'utf8');
  assert.match(preserved, /报告生成时间 <time datetime="2026-11-11T16:59:00.000Z">2026-11-12 00:59:00（北京时间）<\/time>/);
  assert.equal(JSON.parse(await readFile(f.layout.progressPath, 'utf8')).userNote, '并发修改');
  const now = () => new Date('2026-11-12T01:00:00Z');
  await assert.rejects(renderReport(args, { now, updateProgress: async () => { throw new Error('模拟文件占用'); } }), /同步.*app/);
  const report = await renderReport(args, { now });
  assert.equal(report.rowCount, 5);
  assert.equal(await readFile(report.output, 'utf8'), preserved);
  await writeFile(report.output, '<html>用户改动</html>');
  await assert.rejects(renderReport(args, { now }), /已存在|另存/);
});

test('task inspection joins every duplicate row to its exact source and keeps originals read-only', async t => {
  const f = await prepared(t);
  const args = ['inspect', '--task', f.task.taskFile, '--project', f.project, '--mode', f.mode];
  const summary = await csv(args);
  assert.equal(summary.statistics.rowCount, 5);
  assert.equal(summary.groups.length, 1);
  assert.equal(summary.rows, undefined);
  const group = await csv([...args, '--group', summary.groups[0].id]);
  assert.equal(group.rows.length, 5);
  assert.equal(new Set(group.rows.map(r => r.rowId)).size, 5);
  assert.deepEqual(group.rows.map(r => r.codeLocation), Array.from({length:5}, (_,i) => `entry/src/A.ets:${i+1}`));
  assert.equal(group.group.version, '26.0.0(26) Beta1');
  // 物理文件列表在 group.files，行内只记 fileIndex，避免逐行重复绝对路径。
  assert.ok(group.rows.every((r, i) => Number.isInteger(r.fileIndex) && group.group.files[r.fileIndex].path
    && Number.isInteger(r.line)
    && !['version','sourceReference','gaps','column','logicalRow','physicalFile','ref'].some(key => Object.hasOwn(r, key))));
  assert.deepEqual(group.group.files.map(file => Object.keys(file)), [['path','rowCount']]);
  assert.equal(group.ruleGapReviews, undefined);
  const output = path.join(f.root, 'packet', 'group.json');
  const saved = await csv([...args, '--group', summary.groups[0].id, '--output', output]);
  assert.equal(saved.output, output);
  assert.deepEqual(JSON.parse(await readFile(output, 'utf8')), {ok:true, result:group});
  await assert.rejects(csv([...args, '--group', 'foreign-group']), /分组/);
  await assert.rejects(csv([...args, '--output', f.layout.rawCsv]), /覆盖/);
  await assert.rejects(csv([...args, '--output', f.groupPath]), /覆盖/);
  const state = await csv(['validate', '--task', f.task.taskFile, '--project', f.project, '--mode', f.mode]);
  assert.equal(state.validationScope, 'STRUCTURE_ONLY');
  assert.deepEqual(await readFile(f.layout.rawCsv), f.raw);
});

test('inspection retains identical rows even when file locations are deduplicated', async t => {
  const f = await setup(t);
  const rows = parseCsv(f.raw.toString()).rows;
  rows[1]['Code Location'] = rows[0]['Code Location'];
  rows[2]['Code Location'] = rows[0]['Code Location'];
  const input = path.join(f.root, 'duplicates.csv'); await writeFile(input, stringifyCsv(UPGRADE_HEADERS, rows));
  const task = await initTask(f.root, {projects:[f.project]});
  await importTaskCsv(task.taskFile, {projectPath:f.project, mode:'upgrade', inputCsv:input});
  const options = ['--task', task.taskFile, '--project', f.project, '--mode', 'upgrade'];
  const prepared = await csv(['prepare', ...options]);
  const result = await csv(['inspect', ...options, '--group', prepared.groups[0].id]);
  assert.deepEqual(result.rows.slice(0,3).map(r => r.codeLocation), Array(3).fill('entry/src/A.ets:1'));
  assert.equal(new Set(result.rows.map(r => r.rowId)).size,5);
  assert.equal(result.statistics.rowCount,5);
});

test('unknown identities retain independent groups and explicit gaps in task inspection', async t => {
  const f = await setup(t, 'upgrade', 2), rows = parseCsv(f.raw.toString()).rows;
  for (const row of rows) row['Rule ID'] = '';
  const input = path.join(f.root, 'unknown.csv'); await writeFile(input, stringifyCsv(UPGRADE_HEADERS, rows));
  const task = await initTask(f.root, {projects:[f.project]});
  await importTaskCsv(task.taskFile, {projectPath:f.project, mode:'upgrade', inputCsv:input});
  const options = ['--task', task.taskFile, '--project', f.project, '--mode', 'upgrade'];
  await csv(['prepare', ...options]);
  const summary = await csv(['inspect', ...options]);
  assert.equal(new Set(summary.groups.map(g => g.id)).size,2);
  for (const group of summary.groups) {
    const packet = await csv(['inspect', ...options, '--group', group.id]);
    assert.equal(packet.rows.length,1);
    assert.ok(packet.rows[0].gaps.length > 0);
  }
});

test('validation diagnoses 2+15 pending rows without PENDING literals and exports immutable evidence', async t => {
  const f = await setup(t,'upgrade',20), rows = parseCsv(f.raw.toString()).rows;
  for (const [index,row] of rows.entries()) row['Rule ID'] = index < 2 ? 'CH1' : 'CH2';
  rows[1]['Code Location'] = rows[0]['Code Location'];
  const input = path.join(f.root,'two-groups.csv'); await writeFile(input,stringifyCsv(UPGRADE_HEADERS,rows));
  const task = await initTask(f.root,{projects:[f.project]});
  const {outputLayout:layout} = await importTaskCsv(task.taskFile,{projectPath:f.project,mode:'upgrade',inputCsv:input});
  const args = ['--task',task.taskFile,'--project',f.project,'--mode','upgrade'];
  const prepared = await csv(['prepare',...args]);
  const groupFiles = prepared.groups.map(ref => path.join(layout.deliveryDirectory,ref.record));
  for (const [index,file] of groupFiles.entries()) {
    const group = JSON.parse(await readFile(file,'utf8'));
    group.rowResults.forEach((row,i) => Object.assign(row,{
      category:'可选适配',outcome:index === 0 || i < 15 ? 'DECISION_REQUIRED' : 'NO_CHANGE',
      reason:'已有逐行判断，等待实际业务决定',next:'',changes:[],
    }));
    await writeFile(file,JSON.stringify(group,null,2));
  }
  const sources = [task.taskFile,layout.rawCsv,layout.progressPath,...groupFiles];
  const before = await Promise.all(sources.map(file => readFile(file)));
  const summary = await csv(['validate',...args]);
  assert.equal(summary.pendingCount,17);
  assert.deepEqual(summary.pendingGroups,prepared.groups.map((ref,index) => ({
    id:ref.id,record:ref.record,rowCount:index === 0 ? 2 : 18,pendingCount:index === 0 ? 2 : 15,
  })));
  assert.equal(summary.pendingRows,undefined);
  const detailed = await csv(['validate',...args,'--details']);
  assert.equal(detailed.pendingRows.length,17);
  assert.equal(new Set(detailed.pendingRows.map(row => row.rowId)).size,17);
  assert.ok(detailed.pendingRows.every(row => row.outcome === 'DECISION_REQUIRED' && row.category === '可选适配'
    && row.next === '' && row.pendingFields.join() === 'outcome' && row.groupId && row.record));
  const output = path.join(layout.deliveryDirectory,'evidence','只读诊断 #.json');
  const saved = await csv(['validate',...args,'--details','--output',output]);
  assert.equal(saved.pendingCount,17);
  assert.deepEqual(JSON.parse(await readFile(output,'utf8')),{ok:true,result:detailed});
  await csv(['validate',...args,'--details','--output',output]);
  for (const source of [...sources,path.join(f.project,'entry','src','A.ets')])
    await assert.rejects(csv(['validate',...args,'--details','--output',source]),/覆盖/);
  const alias = path.join(f.root,'delivery alias');
  await symlink(layout.deliveryDirectory,alias,process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(csv(['validate',...args,'--output',path.join(alias,path.basename(layout.rawCsv))]),/覆盖/);
  assert.deepEqual(await Promise.all(sources.map(file => readFile(file))),before);
  await writeFile(output,'用户保留内容');
  await assert.rejects(csv(['validate',...args,'--details','--output',output]),/另存/);
  assert.equal(await readFile(output,'utf8'),'用户保留内容');
  const bad = JSON.parse(await readFile(groupFiles[0],'utf8')); bad.rowResults.push(bad.rowResults[0]);
  await writeFile(groupFiles[0],JSON.stringify(bad));
  const invalidOutput = path.join(f.root,'invalid-output.json');
  await assert.rejects(csv(['validate',...args,'--details','--output',invalidOutput]),{code:'GROUP_RESULTS_INVALID'});
  await assert.rejects(readFile(invalidOutput),{code:'ENOENT'});
});

for (const mode of ['upgrade','deprecated']) test(`${mode} diagnostics preserve zero and independent follow-up causes in LF/CRLF JSON`, async t => {
  const f = await prepared(t,mode), group = await assess(f);
  const args = ['--task',f.task.taskFile,'--project',f.project,'--mode',mode];
  const clear = await csv(['validate',...args,'--details']);
  assert.equal(clear.pendingCount,0); assert.deepEqual(clear.pendingGroups,[]); assert.deepEqual(clear.pendingRows,[]);
  await assert.rejects(csv(['validate',...args,'--details=invalid']),/boolean/);
  Object.assign(group.rowResults[0],{outcome:'NO_CHANGE',changes:[],next:'待核对本轮编译'});
  if (mode === 'upgrade') group.rowResults[1].category = '待分类';
  for (const newline of ['\n','\r\n']) {
    await writeFile(f.groupPath,JSON.stringify(group,null,2).replaceAll('\n',newline));
    const before = await readFile(f.groupPath);
    const diagnostic = await csv(['validate',...args,'--details']);
    assert.equal(diagnostic.pendingCount,mode === 'upgrade' ? 2 : 1);
    assert.deepEqual(diagnostic.pendingRows[0].pendingFields,['next']);
    if (mode === 'upgrade') assert.deepEqual(diagnostic.pendingRows[1].pendingFields,['category']);
    assert.deepEqual(await readFile(f.groupPath),before);
  }
  group.rowResults[0].outcome = 'EVIDENCE_GAP';
  if (mode === 'upgrade') group.rowResults[0].category = '待分类';
  await writeFile(f.groupPath,JSON.stringify(group));
  const combined = await csv(['validate',...args,'--details']);
  assert.equal(combined.pendingCount,mode === 'upgrade' ? 2 : 1);
  assert.deepEqual(combined.pendingRows[0].pendingFields,mode === 'upgrade' ? ['outcome','next','category'] : ['outcome','next']);
});

test('方案类别贯穿派发、接收、批准、设备范围与报告，重复调用按条目统计', async t => {
  const index = JSON.parse(await readFile(new URL('../../../references/changelogs/changelogs-index.json', import.meta.url)));
  assert.equal(index.documents.find(doc => doc.changeId === 'CH2026030208973')?.adaptationSolutionCategory, 'GUIDANCE_ONLY');
  assert.equal(index.documents.find(doc => doc.changeId === 'CH2026033084250')?.adaptationSolutionCategory, 'GUIDANCE_ONLY');
  assert.equal(index.documents.find(doc => doc.changeId === 'CH2025112446948')?.adaptationSolutionCategory, 'CLEAR_FIX');
  assert.equal(index.documents.find(doc => doc.changeId === 'CH2026042864213')?.adaptationSolutionCategory, 'GUIDANCE_ONLY');
  const rows = ['155','172','172','164','164','251'].map((id, i) => {
    const doc = index.documents.find(item => item.changeId === id);
    return { Title: doc.title, 'Changed in SDK': doc.version, 'Rule ID': id, 'Code Location': `entry/src/A.ets:${i+1}` };
  });
  const f = await prepared(t, 'upgrade', 0, rows);
  const args = ['--task', f.task.taskFile, '--project', f.project, '--mode', f.mode];
  await csv(['prefilter-assessment', ...args]);
  const { groups, blocked } = await csv(['prepare-assessment', ...args]);
  assert.deepEqual(blocked, []);
  assert.deepEqual(groups.map(group => group.solutionSource?.adaptationSolutionCategory).sort(),
    ['CLEAR_FIX','GUIDANCE_ONLY','PARTIAL_FIX','UI_IMPACT_ONLY']);
  const proposals = [], excluded = [];
  for (const { groupId, solutionSource, draftFile, inputFile } of groups) {
    const draft = JSON.parse(await readFile(draftFile, 'utf8'));
    const inputPacket = JSON.parse(await readFile(inputFile, 'utf8'));
    assert.deepEqual(inputPacket.result.group.solutionSource, solutionSource);
    const rowIdByRowId = new Map(inputPacket.result.rows.map(row => [row.rowId, row.rowId]));
    const type = solutionSource.adaptationSolutionCategory;
    const input = [...args, '--group', groupId, '--input', draftFile];
    const check = async () => {
      await writeFile(draftFile, JSON.stringify(draft));
      return csv(['check-assessment', ...input]);
    };
    const item = draft.items[0];
    Object.assign(item, { category:'必须适配', reason:'已核对调用条件 <script>', evidence:['源码及官方章节'] });
    await assert.rejects(check(), /solution/);
    if (type === 'GUIDANCE_ONLY' || type === 'UI_IMPACT_ONLY') {
      Object.assign(item, { category:'可选适配', outcome:'REPORT_ONLY', solution: type === 'GUIDANCE_ONLY'
        ? { advice:'区分左键与右键 <button>' }
        : { component:'订单页边框', scenario:'展开详情', before:'边框内绘制', after:'向外延伸' } });
    } else {
      if (type === 'PARTIAL_FIX') {
        const id = item.rowIds.pop();
        draft.items.push({ ...item, rowIds:[id], category:'可选适配', outcome:'REPORT_ONLY',
          solution:{ scenario:'空文件合法', advice:'保留原分支' } });
      }
      item.solution = { scenario:'命中业务分支', proposal:'修改目标调用' };
      item.category = '可选适配';
      await assert.rejects(check(), /solution/);
      item.outcome = 'DECISION_REQUIRED';
      if (type === 'CLEAR_FIX') {
        await check();
        assert.deepEqual(allowedActions(item, solutionSource), ['APPLY_APPROVED_CHANGE','ACCEPT_NEW_BEHAVIOR']);
        const proposal = item.solution;
        Object.assign(item, { outcome:'REPORT_ONLY', solution:{ advice:'自行判断' } });
        await assert.rejects(check(), /solution/);
        item.solution = proposal;
      } else {
        await assert.rejects(check(), /solution/);
      }
      Object.assign(item, { category:'必须适配', outcome:'PENDING' });
    }
    await check();
    const received = await csv(['import-assessment', ...input]);
    assert.deepEqual(received.actionOptions[0].actions,item.outcome==='REPORT_ONLY' ? [] : ['APPLY_APPROVED_CHANGE']);
    for (const row of draft.items) {
      const rowIds = row.rowIds.map(rowId => rowIdByRowId.get(rowId) ?? rowId);
      (row.outcome === 'REPORT_ONLY' ? excluded : proposals).push({ groupId, id:rowIds[0], rowIds,
        assessmentSha256:received.assessmentSha256, action:'APPLY_APPROVED_CHANGE', description:'仅修改指定调用' });
    }
  }
  const file = path.join(f.root, 'proposal.json'); let plan = path.join(f.layout.deliveryDirectory, 'spec.md');
  const propose = async items => {
    await writeFile(file, JSON.stringify({ narrative:'修复明确调用', items }));
    return csv(['prepare-spec', ...args, '--input', file, '--output', plan]);
  };
  for (const item of excluded) await assert.rejects(propose([item]), /批准范围/);
  const first = await propose(proposals);
  await writeFile(file,JSON.stringify({plan,proposalSha256:first.proposalSha256,declinedItems:[proposals[0].id],answer:'暂不实施',source:'reply:0'}));
  await csv(['record-decision',...args,'--input',file]);
  assert.equal((await csv(['inspect','--spec',...args])).recommendedTestScope.rowCount,0);
  plan=path.join(f.layout.deliveryDirectory,'spec-v2.md');
  proposals[0].id='reapproved';
  const { proposalSha256 } = await propose(proposals);
  const inspect = () => csv(['inspect', '--spec', ...args]);
  assert.equal((await inspect()).recommendedTestScope.rowCount, 0);
  await writeFile(file, JSON.stringify({ plan, proposalSha256, approvedItemIds:[proposals[0].id],
    answer:'只改第一项', source:'reply:1' }));
  await csv(['record-approval', ...args, '--input', file]);
  const { recommendedTestScope: scope } = await inspect();
  assert.deepEqual(scope.rowIds, proposals[0].rowIds);
  const output=path.join(f.root,'reachability.json');
  const query=['inspect','--spec',...args,'--output',output];
  await csv(query);
  const template=JSON.parse(await readFile(output,'utf8')).result.reachabilityTemplate;
  assert.deepEqual(template.map(row=>row.rowId),scope.rowIds);
  await assert.rejects(csv(query),/EEXIST/);
  await assert.rejects(csv(['inspect','--spec',...args,'--reachability','[]']),/文件路径/);
  assert.deepEqual(scope.modifiedRowIds, []);
  const options = { sourceId:'app', taskFile:f.task.taskFile, projectPath:f.project };
  const dir = path.join(f.root, 'runtime');
  await mkdir(dir);
  const authorize = async (selection,mode='AFTER_ONLY') => {
    const source = createSource(f.raw, 'app', selection);
    await writeFile(path.join(dir, 'sources.json'), JSON.stringify([source]));
    await prepareSmokeScope(dir, options, { mode, selection, scope:'IMPLEMENTATION', answer:'实施修改行', source:mode==='COMPARE'?'reply:3':'reply:2' });
    return source;
  };
  await assert.rejects(authorize('all'), /实施修改行/);
  await writeFile(file,JSON.stringify({plan,proposalSha256,reviewSha256:(await inspect()).reviewSha256,
    approvedItemIds:[proposals[1].id],answer:'也实施第二项',source:'reply:1b'}));
  await csv(['record-approval',...args,'--input',file]);
  const authorized=(await inspect()).recommendedTestScope.rowIds;
  assert.equal(authorized.length,2);
  const source = await authorize(authorized);
  const readSpec=async()=>JSON.parse(await readFile(path.join(dir,'test-spec.json'),'utf8'));
  const baseline=path.join(dir,'semantic-baseline.json');
  await writeFile(baseline,'baseline');
  await recordImplementationBaseline({sources:[source],spec:await readSpec()},baseline);
  await assert.rejects(taskSmokeBinding(source, { ...options, requireModified:true }), /尚未实施/);
  const patchFile = path.join(f.root, 'patch.json');
  const patchArgs = [...args, '--group', proposals[0].groupId];
  await csv(['draft-resolution', ...patchArgs, '--approval', proposals[0].id, '--output', patchFile]);
  const patch = JSON.parse(await readFile(patchFile, 'utf8'));
  Object.assign(patch.updates[0], { next:'', changes:['修复目标调用'], resolution:{ reason:'已修改', evidence:['差异'] } });
  await writeFile(patchFile, JSON.stringify(patch));
  await csv(['update-resolution', ...patchArgs, '--input', patchFile]);
  assert.deepEqual((await inspect()).recommendedTestScope.modifiedRowIds, scope.rowIds);
  const smaller=await authorize(scope.rowIds);
  const spec=await readSpec();
  const omitted=await verifySmokeScope({spec,sources:[smaller]},{requireModified:true});
  assert.equal(omitted.size,1);
  assert.equal(spec.smoke.bindings[0].baselineSha256,sha256('baseline'));
  const {runtimeScope}=await csv(['validate',...args,'--summary']);
  assert.deepEqual([runtimeScope.selected,runtimeScope.planned,runtimeScope.executed,runtimeScope.outside],[2,1,0,4]);
  assert.equal(runtimeScope.excludedRows[0].reason,'未实施');
  const empty=await authorize([]);
  const restricted=await taskSmokeBinding(empty,options);
  assert.deepEqual(restricted.authorizedRowIds,authorized);
  assert.deepEqual(restricted.rowIds,[]);
  assert.equal(restricted.history.length,2);
  assert.equal(restricted.history[0].source,'reply:2');
  const before=path.join(dir,'packages','before','package.json');
  const after=path.join(dir,'packages','after','package.json');
  await mkdir(path.dirname(before),{recursive:true});
  await writeFile(before,JSON.stringify({phase:'before',original:true,evidenceVersion:2,buildBinding:{}}));
  const compareDir=path.join(f.root,'compare');
  await mkdir(compareDir);
  const compare=async selection=>{
    const source=createSource(f.raw,'app',selection);
    await writeFile(path.join(compareDir,'sources.json'),JSON.stringify([source]));
    const binding=await prepareSmokeScope(compareDir,{...options,beforeDirectory:path.join(dir,'packages')},
      {mode:'COMPARE',selection,scope:'IMPLEMENTATION',answer:'前后对比',source:'reply:3'});
    return {sources:[source],spec:{smoke:{bindings:[binding]}}};
  };
  const initial=await compare(authorized);
  await recordImplementationBaseline(initial,baseline);
  await mkdir(path.dirname(after));
  await writeFile(after,'{}');
  const subset=await compare(scope.rowIds);
  assert.equal((await verifySmokeScope(subset,{requireModified:true})).size,1);
  await writeFile(before,'{}');
  await assert.rejects(compare(scope.rowIds),/不能更换原包/);
  const report = await reportCli(['render', '--task', f.task.taskFile, '--mode', f.mode]);
  const html = await readFile(report.output, 'utf8');
  assert.match(html, /选定 2 处调用.*2 处未执行.*未实施/);
  assert.doesNotMatch(html, /原始授权|纳入计划|授权范围通过率/);
  assert.match(html, /未实施 1 处/);
  // 设备未运行的结论显示在「真机执行」表的状态列。
  assert.match(html, /<h3>真机执行<\/h3>[\s\S]*?status-pill pill-warn">未执行</);
  assert.match(html, /扫描范围：6 处调用/);
  assert.match(html, /仅提示 4 处|4<\/b> 处仅提示/);
  assert.doesNotMatch(html, /solution-notices|建议与影响|<dt>建议<|<dt>影响</);
  const panel = html.slice(html.indexOf('id="csv-assessment-0"'), html.indexOf('id="verification"'));
  assert.match(panel, /修改建议[\s\S]*区分左键与右键 &lt;button&gt;/);
  assert.match(panel, /订单页边框[\s\S]*变更前[\s\S]*边框内绘制[\s\S]*变更后[\s\S]*向外延伸[\s\S]*界面影响/);
  assert.equal((panel.match(/保留原分支/g) ?? []).length, 1);
  assert.match(panel, /处理：[^<]*仅建议/);
  assert.doesNotMatch(panel, /GUIDANCE_ONLY|UI_IMPACT_ONLY|PARTIAL_FIX/);
  const locations = [...panel.matchAll(/href="#scan-row-0-(\d+)"/g)].map(match => match[1]);
  assert.equal(new Set(locations).size, 6);
  assert.equal(locations.length - new Set(locations).size, 4);
  assert.equal((html.match(/data-row-id=/g) ?? []).length, 6);
  assert.equal((await csv(['verify', ...args])).rowCount, 6);
});

test('group inspection attaches official reading view with indexed rows', async t => {
  const row = (line, definition = 'declare const getTitle: (item: Item) => string') => ({
    Title: '数据库插入长度为0的Uint8Array的数据，getRow', 'Changed in SDK': '5.0.2(14) Beta1',
    'Rule ID': '172', 'Code Location': `entry/src/A.ets:${line}`, 'Api Definition': definition });
  const f = await prepared(t, 'upgrade', 0, [row(2), row(5)]);
  await writeFile(path.join(f.project, 'entry', 'src', 'A.ets'), [
    'function buildTitleBar(item: Item) {',
    '  return getTitle(item);',
    '}',
    'function getTitle(item: Item): string { return "x"; }',
  ].join('\n'));
  const args = ['--task', f.task.taskFile, '--project', f.project, '--mode', f.mode];
  const groupId = f.result.groups[0].id;
  const packet = await csv(['inspect', ...args, '--group', groupId]);
  // procedure 已回退：只读输入不再携带 group.procedure 字段。
  assert.equal(Object.hasOwn(packet.group, 'procedure'), false);
  assert.ok(packet.rows.every(r => packet.group.files[r.fileIndex].path.endsWith(path.join('entry', 'src', 'A.ets'))));
  // rows 索引化：行内 api 指向 apiDefs 去重数组，整组去重后不再逐行重复 API 定义文本。
  assert.deepEqual(packet.apiDefs, ['declare const getTitle: (item: Item) => string']);
  assert.ok(packet.rows.every(r => r.api === 0 && r.apiDefinition === undefined));
  assert.equal(Object.hasOwn(packet, 'callerHints'), false);
  // 索引无法定位条目（标题与版本均无法匹配 changelog）时不带 procedure 与 officialView。
  const unfound = await prepared(t, 'upgrade', 0, [{ Title: '未知变更条目', 'Changed in SDK': '9.9.9(99) Release', 'Rule ID': 'CH-UNKNOWN', 'Code Location': 'entry/src/A.ets:1' }]);
  const unfoundPacket = await csv(['inspect', '--task', unfound.task.taskFile, '--project', unfound.project, '--mode', unfound.mode, '--group', unfound.result.groups[0].id]);
  assert.equal(Object.hasOwn(unfoundPacket.group, 'procedure'), false);
  assert.equal(Object.hasOwn(unfoundPacket, 'officialView'), false);
  const rnoh = await prepared(t, 'upgrade', 0, [{ Title: 'RNOH 变更', 'Changed in SDK': '26.0.0(26)', 'Rule ID': 'RNOH-CH1', 'Code Location': 'entry/src/A.ets:1' }]);
  const rnohPacket = await csv(['inspect', '--task', rnoh.task.taskFile, '--project', rnoh.project, '--mode', rnoh.mode, '--group', rnoh.result.groups[0].id]);
  assert.equal(Object.hasOwn(rnohPacket.group, 'procedure'), false);
  assert.equal(Object.hasOwn(rnohPacket, 'callerHints'), false);
  // 草稿与只读输入都是带缩进的多行 JSON，便于读取工具分段阅读而不被 2000 字符截断。
  const { groups: preparedGroups } = await csv(['prepare-assessment', ...args]);
  assert.equal(preparedGroups.length, 1);
  const inputText = await readFile(preparedGroups[0].inputFile, 'utf8');
  const draftText = await readFile(preparedGroups[0].draftFile, 'utf8');
  assert.ok(inputText.split('\n').length > 2);
  assert.ok(draftText.split('\n').length > 2);
  assert.match(inputText, /^\{\n  "ok": true,/);
  assert.match(draftText, /^\{\n  "schemaVersion": 1,/);
  assert.doesNotMatch(inputText, /"procedure":/);
  // 只读输入附带官方正文阅读视图：定位与原文一致，噪声已剥离，行号不偏移。
  const index = JSON.parse(await readFile(new URL('../../../references/changelogs/changelogs-index.json', import.meta.url)));
  const entryDoc = index.documents.find(item => item.changeId === '172');
  assert.equal(packet.officialView.path, entryDoc.path);
  assert.equal(packet.officialView.documentSha256, entryDoc.sha256);
  assert.equal(packet.officialView.startLine, entryDoc.startLine);
  assert.ok(packet.officialView.endLine >= packet.officialView.startLine);
  assert.equal(packet.officialView.text.split('\n').length, packet.officialView.endLine - packet.officialView.startLine + 1);
  assert.equal(packet.officialView.viewBytes < packet.officialView.originalBytes || packet.officialView.removed.images + packet.officialView.removed.links + packet.officialView.removed.bareUrls + packet.officialView.removed.htmlComments === 0, true);
  const parsedInput = JSON.parse(inputText);
  assert.deepEqual(parsedInput.result.officialView, packet.officialView);
  assert.equal(Object.hasOwn(rnohPacket, 'officialView'), false);
});

test('164 和 336 新任务未预筛选时拒绝检查和接收，组及进度保持原样',async t=>{
  const index=JSON.parse(await readFile(new URL('../../../references/changelogs/changelogs-index.json',import.meta.url)));
  for (const id of ['164','336']) {
    const doc=index.documents.find(d=>d.changeId===id);
    const f=await prepared(t,'upgrade',0,[{...usb,Title:doc.title,'Rule ID':id,'Changed in SDK':doc.version}]);
    const args=['--task',f.task.taskFile,'--project',f.project,'--mode',f.mode,'--group',f.progress.groups[0].id];
    const draft=path.join(f.root,'draft.json'), files=[f.groupPath,f.layout.progressPath];
    const snapshot=()=>Promise.all(files.map(file=>readFile(file,'utf8')));
    const original=await snapshot();
    assert.equal((await csv(['draft-assessment',...args,'--output',draft])).prefilterStatus,'PENDING');
    for (const command of ['check-assessment','import-assessment']) await assert.rejects(csv([command,...args,'--input',draft]),/prefilter-assessment/);
    assert.deepEqual(await snapshot(),original);
  }
});

test('static prefilter registers project-level rows without assessment', async t => {
  const index = JSON.parse(await readFile(new URL('../../../references/changelogs/changelogs-index.json', import.meta.url)));
  const rowOf = (id, extra = {}) => {
    const doc = index.documents.find(item => item.changeId === id);
    return { Title: doc.title, 'Changed in SDK': doc.version, 'Rule ID': id, 'Code Location': 'entry/src/A.ets:1', ...extra };
  };

  // 依赖 procedure 的 noAction 规则已回退：189 不再被预筛命中，回到正常评估。
  const silent = await prepared(t, 'upgrade', 0, [rowOf('189')]);
  const silentArgs = ['--task', silent.task.taskFile, '--project', silent.project, '--mode', silent.mode];
  assert.deepEqual((await csv(['prefilter-assessment', ...silentArgs])).assessmentGroupIds, [silent.result.groups[0].id]);

  // CH2026032761266 不做静态预筛，回到正常评估。
  const material = await prepared(t, 'upgrade', 0, [rowOf('CH2026032761266', { 'Api Definition': 'declare const Text: TextInterface' })]);
  const materialArgs = ['--task', material.task.taskFile, '--project', material.project, '--mode', material.mode];
  assert.deepEqual((await csv(['prefilter-assessment', ...materialArgs])).assessmentGroupIds, [material.result.groups[0].id]);

  // 工程级规则：CH2026032801249 直接命中免评估，并在报告中展示人工评估提醒。
  const textStyle = await prepared(t, 'upgrade', 0, [rowOf('CH2026032801249')]);
  const textStyleArgs = ['--task', textStyle.task.taskFile, '--project', textStyle.project, '--mode', textStyle.mode];
  assert.equal((await csv(['prefilter-assessment', ...textStyleArgs])).skippedRowCount, 1);
  const textStyleGroup = JSON.parse(await readFile(textStyle.groupPath, 'utf8'));
  assert.equal(textStyleGroup.changelogAssessment.prefilter.ruleId, 'builtinTextStyle');
  assert.equal(textStyleGroup.rowResults[0].outcome, 'NO_CHANGE');

  // 报告按规则类型给出对应的免评估注释与提醒。
  const gatedHtml = await readFile((await reportCli(['render', '--task', textStyle.task.taskFile, '--mode', textStyle.mode])).output, 'utf8');
  assert.match(gatedHtml, /依据静态预筛（默认显示效果变更，无需逐文件代码适配）直接登记为无需适配/);
  assert.match(gatedHtml, /内置文本样式优化（孤字换行\/小语种行高\/音节换行）可能改变组件布局大小，请根据实际显示效果人工评估并调整布局/);
});

test('已核验的 null 类别条目参与评估，只报告可能影响，禁止建议、方案和批准', async t => {
  const index = JSON.parse(await readFile(new URL('../../../references/changelogs/changelogs-index.json', import.meta.url)));
  const ids = ['159','394','395','CH2025040702131','CH2025040590071','CH2026031731268',
    'CH2026030646632','CH2026031811135','SD1025661813478','CH2025040275645'];
  const rows = ids.map((id,i) => {
    const doc = index.documents.find(item => item.changeId === id);
    return { Title:doc.title, 'Changed in SDK':doc.version, 'Rule ID':id, 'Code Location':`entry/src/Page.ets:${i+1}` };
  });
  const f = await prepared(t,'upgrade',0,rows);
  const args = ['--task',f.task.taskFile,'--project',f.project,'--mode',f.mode];
  await csv(['prefilter-assessment',...args]);
  const {groups} = await csv(['prepare-assessment',...args]);
  assert.equal(groups.length,ids.length);
  for (const {groupId,solutionSource,draftFile} of groups) {
    assert.equal(solutionSource.adaptationSolutionCategory,null);
    const draft = JSON.parse(await readFile(draftFile,'utf8'));
    const item = draft.items[0];
    const input = [...args,'--group',groupId,'--input',draftFile];
    Object.assign(item,{category:'可选适配',outcome:'REPORT_ONLY',reason:'业务显示可能异常',evidence:['调用证据'],solution:{scenario:'打开详情'}});
    if (groupId === groups[0].groupId) {
      for (const key of ['advice','proposal']) {
        item.solution[key] = '不应提交';
        await writeFile(draftFile,JSON.stringify(draft));
        await assert.rejects(csv(['check-assessment',...input]),/字段不允许/);
        delete item.solution[key];
      }
    }
    await writeFile(draftFile,JSON.stringify(draft));
    const received = await csv(['import-assessment',...input]);
    assert.deepEqual(received.actionOptions[0].actions,[]);
  }
  const report = await reportCli(['render','--task',f.task.taskFile,'--mode',f.mode]);
  const html = await readFile(report.output,'utf8');
  assert.doesNotMatch(html,/solution-notices|需开发者自行处理/);
  const panel = html.slice(html.indexOf('id="csv-assessment-0"'),html.indexOf('id="verification"'));
  assert.equal((panel.match(/<dt>可能影响<\/dt>/g) ?? []).length,ids.length);
  assert.match(panel,/打开详情[\s\S]*业务显示可能异常/);
  assert.doesNotMatch(panel,/建议修改方案|修改建议|界面影响|notice-diff/);
});
