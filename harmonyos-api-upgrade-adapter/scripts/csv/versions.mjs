import { taskProject, readGroupResults, updateProgress } from '../shared/platform/group-results.mjs';
import { onlyKeys } from '../shared/platform/assessment-source.mjs';
import { jsonInput, locked, unchanged } from './storage.mjs';

const VERSION_FIELDS = ['oldTarget', 'target', 'compatible', 'oldCompatible'];

// 登记 U03/U09 的版本事实：非严格读取——csv prepare 之后、评估之前就要能写入。
export async function recordVersions(options) {
  const { participant } = await taskProject(options), layout = participant.outputLayout;
  const state = await readGroupResults(participant, options.mode);
  const source = options.value ? { value: options.value, snapshot: null } : await jsonInput(options.input), input = source.value;
  onlyKeys(input, [...VERSION_FIELDS, 'configurationImplementation', 'buildInputsChanged'], options.input);
  const versions = {}, extra = {};
  for (const field of [...VERSION_FIELDS, 'configurationImplementation']) {
    if (input[field] === undefined) continue;
    if (typeof input[field] !== 'string' || !input[field].trim())
      throw new Error(`${field} 必须为非空字符串；未显式设置或依据不足时写明实际状态（如“未配置（由 compatible 兜底）”“未知及原因”）`);
    (field === 'configurationImplementation' ? extra : versions)[field] = input[field];
  }
  if (input.buildInputsChanged !== undefined) {
    if (typeof input.buildInputsChanged !== 'boolean') throw new Error('buildInputsChanged 必须为布尔值');
    extra.buildInputsChanged = input.buildInputsChanged;
  }
  if (!Object.keys(versions).length && !Object.keys(extra).length)
    throw new Error(`至少登记一个字段：${[...VERSION_FIELDS, 'configurationImplementation'].join('、')}`);
  return locked(layout, async () => {
    await unchanged(state, [source.snapshot]);
    const value = { ...state.progress.value, ...extra, versions: { ...(state.progress.value?.versions ?? {}), ...versions } };
    await updateProgress(state.progress, value);
    return { versions: value.versions, configurationImplementation: value.configurationImplementation ?? null };
  });
}
