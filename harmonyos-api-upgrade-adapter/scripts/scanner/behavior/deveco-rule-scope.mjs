import { readFile } from 'node:fs/promises';
import { zipEntries } from '../../shared/format/zip.mjs';
import { sha256, sha256File } from '../../shared/io/fs-utils.mjs';
import { errorWithCode } from '../../shared/platform/errors.mjs';
import { canonicalHarmonyVersion, compareHarmonyVersions, compareConfigurationVersions, parseHarmonyVersion } from '../../shared/platform/version.mjs';

const entryName = 'apiChangeRule/apiChangeRule.json';
const groups = ['ruleRecommend', 'ruleOptional'];
const normalizedId = id => String(id).trim().toLowerCase();
const ruleKey = (id, version) => JSON.stringify([normalizedId(id), canonicalHarmonyVersion(version)]);

export async function loadDevEcoRuleScope(file, platformApis) {
  if (!file) return { audit: { mode: 'LEGACY', reason: 'NO_ASSISTANT_JAR' }, entries: [] };
  const source = { file, entry: entryName };
  try {
    const archive = await readFile(file);
    source.archiveSha256 = sha256(archive);
    const matches = zipEntries(archive, name => name === entryName, {
      maxEntrySize: 16 * 1024 * 1024, maxTotalSize: 16 * 1024 * 1024,
    });
    if (!matches.length) return { audit: { mode: 'LEGACY', reason: 'NO_RULE_LIST', source }, entries: [] };
    if (matches.length !== 1) throw new Error('JAR 包含重复的扫描规则清单');
    const [{ bytes }] = matches;
    source.sha256 = sha256(bytes);
    const tree = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!Array.isArray(tree)) throw new Error('扫描规则清单必须是数组');
    const entries = groups.flatMap(group => {
      const matching = tree.filter(node => node?.id === group);
      if (!matching.length) return [];
      if (matching.length !== 1 || !Array.isArray(matching[0].children))
        throw new Error(`扫描规则清单分组无效（${group}）`);
      return matching[0].children.map(node => {
        const ruleId = ['string', 'number'].includes(typeof node?.id) ? String(node.id).trim() : '';
        const title = typeof node?.title === 'string' ? node.title : '';
        if ((!ruleId && !title.trim()) || typeof node?.sdkVersion !== 'string')
          throw new Error(`扫描规则清单条目缺少有效的 ID、标题或 SDK 版本（${group}）`);
        return { group, ruleId: ruleId || null, changedInSdk: canonicalHarmonyVersion(parseHarmonyVersion(node.sdkVersion, platformApis)),
          title, url: typeof node.url === 'string' ? node.url : '' };
      });
    });
    if (!entries.length)
      return { audit: { mode: 'LEGACY', reason: 'NO_LISTED_RULES', source }, entries: [] };
    const includedGroups = [...new Set(entries.map(entry => entry.group))];
    return { audit: { mode: 'LISTED', source, includedGroups }, entries };
  } catch (error) {
    const warning = `无法读取 DevEco 扫描规则清单 ${file}!/${entryName}（${error.message}），沿用原有扫描范围。`;
    return { audit: { mode: 'LEGACY', reason: 'INVALID_RULE_LIST', source, warning }, entries: [] };
  }
}

export async function verifyDevEcoRuleScope(source) {
  if (!source?.archiveSha256) return;
  const current = await sha256File(source.file).catch(() => null);
  if (current !== source.archiveSha256)
    throw errorWithCode(`DevEco 扫描规则清单来源已变化：${source.file}`, 'SOURCE_CHANGED_DURING_SCAN', [source.file]);
}

export function applyDevEcoRuleScope(rules, scope, officialComparison) {
  if (scope.audit.mode === 'LEGACY') return { rules, excluded: [] };

  const listed = new Set(scope.entries.filter(entry => entry.ruleId).map(entry => ruleKey(entry.ruleId, entry.changedInSdk)));
  const listedBySource = new Set(officialComparison.entries.filter(entry => entry.ruleListEvidence?.some(rule => !rule.ruleId))
    .map(entry => ruleKey(entry.sourceReference, entry.changedInSdk)));
  const selected = [], excluded = [];
  for (const rule of rules) {
    const { ruleId, changedInSdk, title, sourceReference } = rule;
    const key = ruleKey(ruleId, changedInSdk);
    if (listed.has(key) || listedBySource.has(ruleKey(sourceReference, changedInSdk))) selected.push(rule);
    else excluded.push({ ruleId, changedInSdk, title, sourceReference, reason: 'NOT_LISTED' });
  }
  for (const entry of officialComparison.entries) {
    if (entry.status !== 'RULE_AVAILABLE') continue;
    const compare = entry.channel ? compareHarmonyVersions : compareConfigurationVersions;
    const mapsToEntry = rule => rule.sourceReference === entry.sourceReference && compare(rule.changedInSdk, entry.changedInSdk) === 0;
    if (excluded.some(mapsToEntry) && !selected.some(mapsToEntry))
      entry.projectStatus = 'EXCLUDED_BY_DEVECO_RULE_SCOPE';
  }
  return { rules: selected, excluded };
}
