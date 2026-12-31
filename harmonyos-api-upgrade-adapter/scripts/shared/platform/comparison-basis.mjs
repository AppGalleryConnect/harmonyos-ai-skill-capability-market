import { normalizeComparablePath } from './paths.mjs';
import { apiLevelOf } from './version.mjs';

// Historical archives may have only module.json. Never decode a target level from a build number.
export function comparisonBasis(packages, mode) {
  if (mode !== 'COMPARE') return null;
  const a = packages?.before, b = packages?.after;
  const first = a?.rawIdentity, last = b?.rawIdentity;
  const level = n => Number.isSafeInteger(n) && n > 0 ? n : null;
  const beforeTarget = level(first?.target), afterTarget = level(last?.target);
  const beforeApi = level(first?.targetApi), afterApi = level(last?.targetApi);
  const beforeCompatible = level(first?.compatible), afterCompatible = level(last?.compatible);
  const facts = { beforeTarget, afterTarget, beforeApi, afterApi, beforeCompatible, afterCompatible,
    beforeCompatibleApi: level(first?.compatibleApi), afterCompatibleApi: level(last?.compatibleApi) };
  const pair = (x, y) => (x ?? '未知') + ' → ' + (y ?? '未知');
  const detail = 'target 编码 ' + pair(beforeTarget, afterTarget) + '，最低兼容编码 ' + pair(beforeCompatible, afterCompatible);
  const mismatch = ['bundle', 'module', 'ability'].some(k => first?.[k] && last?.[k] && first[k] !== last[k])
    || (a?.product && b?.product && a.product !== b.product);
  const conflict = [first, last].some(identity => ['target', 'compatible'].some(field =>
    level(identity?.[field]) && level(identity[field + 'Api']) && apiLevelOf(identity[field]) !== identity[field + 'Api']));
  if (mismatch || conflict || !beforeTarget || !afterTarget)
    return { ...facts, kind: 'UNKNOWN', reason: (mismatch ? '阶段包身份不匹配' : conflict ? '包内 API 级别与编码相互矛盾，' + detail : '缺少阶段包版本证据') + '，无法确认对比性质。' };
  let kind, description;
  if (beforeTarget === afterTarget) {
    kind = 'SAME_TARGET_REPAIR';
    description = '同 target 修复前后，API ' + pair(beforeApi, afterApi) + '，不证明跨级升级';
  } else if (!beforeApi || !afterApi) {
    kind = 'UNKNOWN';
    description = '缺少 pack.info 中的 target API 级别，无法判定是否跨级';
  } else if (beforeApi === afterApi) {
    kind = 'SAME_API_DIFFERENT_TARGET';
    description = '同一 API 级别（API ' + beforeApi + '），target 编码有变化，不证明跨级升级';
  } else {
    kind = 'TARGET_CHANGE';
    description = 'API ' + pair(beforeApi, afterApi) + (beforeApi < afterApi ? '（升级）' : '（降级）');
  }
  const changes = [];
  if (a.inputs?.length && b.inputs?.length) {
    const prior = new Map(a.inputs.map(i => [normalizeComparablePath(i.path), i.sha256]));
    const changed = b.inputs.filter(i => prior.get(normalizeComparablePath(i.path)) !== i.sha256).length;
    const current = new Set(b.inputs.map(i => normalizeComparablePath(i.path)));
    const removed = [...prior.keys()].filter(file => !current.has(file)).length;
    if (removed) changes.push('修改后构建输入清单减少 ' + removed + ' 项');
    if (changed) changes.push('修改后有 ' + changed + ' 个新增或变化的构建输入');
  }
  if (beforeCompatible && afterCompatible && beforeCompatible !== afterCompatible) changes.push('最低兼容编码不同');
  return { ...facts, kind, reason: [description, detail, ...changes,
    '仅说明已覆盖场景的前后表现，不能单独归因于 target'].join('。') + '。' };
}
