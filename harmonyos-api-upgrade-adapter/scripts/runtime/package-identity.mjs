import { readZipTextEntries } from '../shared/format/zip.mjs';
import { requireValue } from './contracts.mjs';
import { apiLevelOf, parseHarmonyVersion } from '../shared/platform/version.mjs';

// 保留包内原始编码，与设备返回原值比较，不从ROM名称或版本字符串猜API编码。
export async function packageIdentity(file, moduleName) {
  const entries = await readZipTextEntries(file, name => name === 'module.json' || name === 'pack.info');
  const modules = entries.filter(e => e.name === 'module.json');
  requireValue(modules.length === 1, 'HAP/HSP缺少唯一module.json');
  const { app, module } = JSON.parse(modules[0].text);
  const packs = entries.filter(e => e.name === 'pack.info');
  requireValue(packs.length <= 1, '包内存在重复 pack.info');
  const [pack] = packs;
  const declarations = pack ? JSON.parse(pack.text).summary?.modules?.filter(m => m.distro?.moduleName === module.name) : null;
  requireValue(!declarations || declarations.length <= 1, 'pack.info 有重复模块声明');
  const api = declarations?.[0]?.apiVersion;
  requireValue(app && module && typeof app.bundleName === 'string' && Number.isSafeInteger(app.targetAPIVersion) &&
    Number.isSafeInteger(app.minAPIVersion) && Number.isSafeInteger(app.versionCode), '包内身份或版本缺失');
  if (api) requireValue(api.target === apiLevelOf(app.targetAPIVersion) && api.compatible === apiLevelOf(app.minAPIVersion),
    'pack.info 与 module.json 的 target 或 compatible 级别冲突');
  return { bundle: app.bundleName, module: module.name, ability: module.mainElement,
    target: app.targetAPIVersion, compatible: app.minAPIVersion, versionCode: app.versionCode,
    targetApi: api?.target ?? null, compatibleApi: api?.compatible ?? null,
    primary: module.name === moduleName };
}
function checkPackageVersion(declared, raw, packageApi, field) {
  const text = String(declared).trim();
  let apiLevel = /^\d+$/.test(text) ? Number(text) : null;
  if (apiLevel === null) {
    const version = parseHarmonyVersion(text);
    apiLevel = version.apiLevel;
    if (version.major >= 26 && raw >= 100000) {
      // Hvigor's composite version reserves the final three decimal places for the API level.
      const platform = (version.major * 100 + version.minor) * 100 + version.patch;
      requireValue(version.minor < 100 && version.patch < 100 && Math.trunc(raw / 1000) === platform,
        `包内完整 ${field} 与构建声明不一致：${raw} / ${declared}`);
      apiLevel ??= apiLevelOf(raw);
    }
  }
  requireValue(Number.isSafeInteger(apiLevel) && apiLevel > 0 && (packageApi === null || packageApi === apiLevel),
    '包内API与构建声明target/compatible不一致');
}

export function checkDeclaration(identity, input) {
  checkPackageVersion(input.target, identity.target, identity.targetApi, 'target');
  checkPackageVersion(input.compatible, identity.compatible, identity.compatibleApi, 'compatible');
}
export function checkInstalled(info, expected) {
  const start = info.indexOf('{'); requireValue(start >= 0, '设备未返回包JSON');
  const bundle = JSON.parse(info.slice(start)), app = bundle.applicationInfo;
  requireValue(bundle.name === expected.bundle && app?.apiTargetVersion === expected.target &&
    app.apiCompatibleVersion === expected.compatible && bundle.versionCode === expected.versionCode &&
    Array.isArray(bundle.hapModuleInfos) && bundle.hapModuleInfos.some(m => m.name === expected.module &&
      (m.mainElementName === expected.ability || m.abilities?.some(a => a.name === expected.ability))), '已安装包target/compatible/版本/模块/Ability与归档包不一致');
  return { bundle: bundle.name, target: app.apiTargetVersion, compatible: app.apiCompatibleVersion, versionCode: bundle.versionCode };
}
