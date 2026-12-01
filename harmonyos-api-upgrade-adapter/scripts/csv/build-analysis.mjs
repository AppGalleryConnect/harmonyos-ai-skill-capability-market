import path from 'node:path';
import { taskProject, readGroupResults, updateProgress } from '../shared/platform/group-results.mjs';
import { readVerification, buildProblemKey } from '../shared/platform/task-view.mjs';
import { onlyKeys } from '../shared/platform/assessment-source.mjs';
import { portablePath, samePath } from '../shared/platform/paths.mjs';
import { jsonInput, locked, unchanged } from './storage.mjs';

const show = problem => problem.location
  ? `${problem.location.file}:${problem.location.line}${problem.location.column ? `:${problem.location.column}` : ''}` : problem.text;

// 登记 U07/U02 对构建回执里每条报错的原因与解决方案。位置与日志行必须和工具从回执日志提取到的一致，
// 模型不能登记日志里不存在的报错；同一次回执重复登记时整体替换。
export async function recordBuildAnalysis(options) {
  const { participant } = await taskProject(options), layout = participant.outputLayout;
  const state = await readGroupResults(participant, options.mode, { strict: true });
  const source = options.value ? { value: options.value, snapshot: null } : await jsonInput(options.input), input = source.value;
  onlyKeys(input, ['record', 'errors'], options.input);
  if (typeof input.record !== 'string' || !input.record.trim()) throw new Error('缺少 record（已登记的构建回执路径）');
  if (!Array.isArray(input.errors) || !input.errors.length) throw new Error('errors 必须为非空数组');
  const record = path.resolve(layout.deliveryDirectory, input.record);
  const references = state.progress.value.verificationSources ?? [];
  const reference = references.find(item => item.kind === 'build' && typeof item.record === 'string' && samePath(item.record, record));
  if (!reference) throw new Error('record 不是已登记的构建回执，请先用 record-verification 登记');
  const actual = await readVerification(state, reference);
  const problems = actual.problems ?? [], located = problems.filter(problem => problem.location);
  const keys = new Set(), analysis = [];
  for (const item of input.errors) {
    onlyKeys(item, ['file', 'line', 'column', 'text', 'cause', 'solution'], options.input);
    for (const key of ['cause', 'solution'])
      if (typeof item[key] !== 'string' || !item[key].trim()) throw new Error(`${key} 必须为非空字符串`);
    let matched;
    if (item.text !== undefined) {
      if (['file', 'line', 'column'].some(key => item[key] !== undefined)) throw new Error('text 与 file/line/column 不能同时提供');
      matched = problems.find(problem => !problem.location && problem.text === String(item.text).trim());
      if (!matched) throw new Error(`text 与回执日志中的行不一致：${String(item.text).slice(0, 120)}`);
    } else {
      if (typeof item.file !== 'string' || !item.file.trim() || !Number.isSafeInteger(item.line) || item.line < 1
        || (item.column !== undefined && (!Number.isSafeInteger(item.column) || item.column < 1)))
        throw new Error('每条报错需要 file 与 line（可选 column），或用 text 指定没有文件位置的日志行');
      const file = portablePath(item.file);
      matched = located.find(problem => (problem.location.platform === 'win32'
        ? problem.location.file.toLowerCase() === file.toLowerCase() : problem.location.file === file)
        && problem.location.line === item.line && (item.column === undefined || problem.location.column === item.column));
      if (!matched) throw new Error(`报错位置与回执日志不一致：${file}:${item.line}${item.column ? `:${item.column}` : ''}。回执日志中的报错位置：${
        located.map(show).join('、') || '没有带文件位置的报错'}`);
    }
    const key = buildProblemKey(matched);
    if (keys.has(key)) throw new Error(`同一报错登记了两次：${show(matched)}`);
    keys.add(key);
    analysis.push({ key, ...(matched.location
      ? { file: matched.location.file, line: matched.location.line, ...(matched.location.column ? { column: matched.location.column } : {}) }
      : { text: matched.text }), cause: item.cause.trim(), solution: item.solution.trim() });
  }
  return locked(layout, async () => {
    await unchanged(state, [source.snapshot, ...actual.snapshots]);
    await updateProgress(state.progress, { ...state.progress.value,
      verificationSources: references.map(item => item === reference ? { ...item, analysis } : item) });
    return { record, analyzed: analysis.length,
      unanalyzed: located.filter(problem => !keys.has(buildProblemKey(problem))).map(show) };
  });
}
