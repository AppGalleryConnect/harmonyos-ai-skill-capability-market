import { compareConfigurationVersions } from './version.mjs';

// 升级报告与 validate 共用的版本展示事实：只整理 progress.versions/configuration 里的已记录值，
// 缺依据时返回空串并由调用方生成“配置记录待补齐”缺口，不用编译 SDK 或其他来源替代。
export function versionText(value) {
  const label = typeof value === 'string' || Number.isFinite(value) ? String(value).trim() : '';
  return ['未知', '—'].includes(label) ? '' : label;
}

export function compatibleVersion(value) {
  const label = versionText(value);
  // Keep the recorded version and API level when a historical entry has a label or a note.
  const match = label.match(/^(?:(?:原值|计划|目标|当前|保持)\s*[:：]?\s*)?((?:\d+\.\d+\.\d+(?:\(\d+(?:\.\d+\.\d+)?\))?|API\s*\d+|\d+)(?:\s+(?:Canary|Beta|Release)\d*)?)(?:\s*(?:（[^）]*）|\([^()]*\)))?$/iu);
  return match?.[1] ?? '';
}

export function compatibleText(value, oldValue) {
  let old, current;
  if (value && typeof value === 'object') {
    old = compatibleVersion(value.old);
    current = compatibleVersion(value.current);
  } else {
    const parts = versionText(value).split(/\s*(?:→|->)\s*/u);
    if (parts.length > 2) return '';
    current = compatibleVersion(parts.at(-1));
    if (parts.length === 2) {
      old = compatibleVersion(parts[0]);
      if (!old) return '';
    }
  }
  if (!current) return '';
  old ||= compatibleVersion(oldValue);
  if (!old || old === current) return current;
  try {
    if (compareConfigurationVersions(old.replace(/^API\s*/i, ''), current.replace(/^API\s*/i, '')) === 0) return current;
  } catch {
    // Historical API labels may lack a platform mapping; show both recorded values.
  }
  return `${old} → ${current}`;
}

export function upgradeVersionDisplay({ versions = {}, configuration = {} } = {}) {
  const oldTarget = versionText(configuration.oldTarget) || versionText(versions.oldTarget);
  const target = versionText(configuration.target) || versionText(versions.target);
  const compatible = compatibleText(configuration.compatible, versions.oldCompatible)
    || compatibleText(versions.compatible, versions.oldCompatible);
  const missing = [['原 target', oldTarget], ['目标 target', target], ['compatible', compatible]]
    .filter(([, value]) => !value).map(([label]) => label);
  return { oldTarget, target, compatible, missing };
}

export const configurationGapLabel = missing => `配置记录待补齐：${missing.join('、')}`;
