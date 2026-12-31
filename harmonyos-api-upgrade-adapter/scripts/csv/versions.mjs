import { ensureThirdPartyReview } from './third-party.mjs';
import { taskProject, readGroupResults, updateProgress } from '../shared/platform/group-results.mjs';
import { onlyKeys } from '../shared/platform/assessment-source.mjs';
import { jsonInput, locked, unchanged } from './storage.mjs';

const VERSION_FIELDS = ['oldTarget', 'target', 'compatible', 'oldCompatible', 'scanFromSource'];

// 登记第 3、9 步的版本事实：非严格读取——csv prepare 之后、评估之前就要能写入。
export async function recordVersions(options) {
  const { participant } = await taskProject(options), layout = participant.outputLayout;
  const state = await readGroupResults(participant, options.mode);
  const source = options.value ? { value: options.value, snapshot: null } : await jsonInput(options.input), input = source.value;
  onlyKeys(input, [...VERSION_FIELDS, 'configurationImplementation', 'buildInputsChanged'], options.input);
  const versions = {}, extra = {};
  for (const field of [...VERSION_FIELDS, 'configurationImplementation']) {
    if (input[field] === undefined) continue;
    if (typeof input[field] !== 'string' || !input[field].trim())
      throw new Error(`${field} 必须为非空字符串；未显式设置或依据不足时写明实际状态（如“未显式配置”“未知及原因”）`);
    if (field === 'scanFromSource' && !['target', 'compatible', 'explicit'].includes(input[field]))
      throw new Error('scanFromSource 仅接受 target、compatible 或 explicit');
    (field === 'configurationImplementation' ? extra : versions)[field] = input[field];
  }
  if (input.buildInputsChanged !== undefined) {
    if (typeof input.buildInputsChanged !== 'boolean') throw new Error('buildInputsChanged 必须为布尔值');
    extra.buildInputsChanged = input.buildInputsChanged;
  }
  if (!Object.keys(versions).length && !Object.keys(extra).length)
    throw new Error(`至少登记一个字段：${[...VERSION_FIELDS, 'configurationImplementation'].join('、')}`);
  const result = await locked(layout, async () => {
    await unchanged(state, source.snapshot ? [source.snapshot] : []);
    const value = { ...state.progress.value, ...extra, versions: { ...(state.progress.value?.versions ?? {}), ...versions } };
    await updateProgress(state.progress, value);
    return { versions: value.versions, configurationImplementation: value.configurationImplementation ?? null };
  });
  await ensureThirdPartyReview(options);
  return result;
}
