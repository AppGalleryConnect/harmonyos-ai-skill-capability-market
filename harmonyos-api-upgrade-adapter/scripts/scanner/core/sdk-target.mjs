import { lookupSdkRelease } from '../../knowledge/sdk-release-source.mjs';
import { publishedScanVersions, scanPlatformApis } from '../../shared/platform/scan-versions.mjs';
import { API_PLATFORM, canonicalHarmonyVersion, compareConfigurationVersions, compareHarmonyVersions,
  parseHarmonyVersion } from '../../shared/platform/version.mjs';
import { errorWithCode } from '../../shared/platform/errors.mjs';

const channelSuffix = /(?:\s|_)(?:Canary|Beta|Release)\d*$/i;
const published = ['5.0.0(12) Release', ...publishedScanVersions].map(version => parseHarmonyVersion(version));
const publishedApis = scanPlatformApis(published);

export async function resolveTargetVersion(input, installedSdk, {
  localVersions, lookupRelease = lookupSdkRelease, env = process.env,
} = {}) {
  const raw = String(input ?? '').trim();
  const numeric = /^\d+$/.test(raw) ? Number(raw) : null;
  const usesSdk = input == null || numeric === installedSdk.apiLevel;
  const exactStage = usesSdk || channelSuffix.test(raw);
  const source = usesSdk ? 'SELECTED_SDK' : numeric === null ? 'EXPLICIT_TARGET' : 'API_LEVEL';
  const result = (target, evidence, requiredIde = target.platformVersion) => ({
    target, exactStage, requiredIde,
    targetResolution: { input, platformVersion: target.platformVersion, apiLevel: target.apiLevel,
      sdkVersion: canonicalHarmonyVersion(target), source, evidence, requiredIde },
  });
  if (usesSdk) return result(installedSdk, { source: 'installed-sdk' });

  let requested;
  try {
    requested = numeric === null ? parseHarmonyVersion(raw, publishedApis)
      : API_PLATFORM.has(numeric) ? parseHarmonyVersion(raw) : null;
  } catch {
    throw errorWithCode(`无法识别升级目标 ${raw}。请使用已支持的 API 等级或完整 SDK 版本。`,
      'TARGET_VERSION_INVALID', { targetVersion: input });
  }
  const matchesPlatform = version => requested ? version.platformVersion === requested.platformVersion : version.apiLevel === numeric;
  const useEvidence = (version, evidence, requiredIde) => {
    if (requested?.apiLevel != null && requested.apiLevel !== version.apiLevel)
      throw errorWithCode(`目标 ${raw} 的 API 级别与已核实版本 ${canonicalHarmonyVersion(version, false)} 不一致。`,
        'TARGET_VERSION_INVALID', { targetVersion: input, evidence });
    return result(version, evidence, requiredIde);
  };
  const stageMatches = candidate => !exactStage || (candidate.channel === requested.channel
    && candidate.channelNumber === requested.channelNumber);
  if (matchesPlatform(installedSdk) && stageMatches(installedSdk))
    return useEvidence(installedSdk, { source: 'installed-sdk' });
  const bundled = published.findLast(candidate => matchesPlatform(candidate) && stageMatches(candidate));
  if (bundled) return useEvidence(bundled, { source: 'bundled' });

  if (localVersions) {
    const candidates = (await localVersions()).map(version => parseHarmonyVersion(version))
      .filter(candidate => matchesPlatform(candidate) && stageMatches(candidate)
        && compareConfigurationVersions(candidate, installedSdk) <= 0);
    if (new Set(candidates.map(candidate => candidate.platformVersion)).size === 1)
      return useEvidence(candidates.at(-1), { source: 'installed-rules' });
  }
  const release = await lookupRelease({ platform: requested?.platformVersion,
    apiLevel: requested?.apiLevel ?? numeric, stage: exactStage && requested ? {
      channel: requested.channel, channelNumber: requested.channelNumber,
    } : null, installedSdk }, { env });
  const { status, version, requiredIde, ...evidence } = release;
  if (status === 'PUBLISHED') return useEvidence(version, evidence, requiredIde);
  const details = { targetVersion: input, installedSdk: canonicalHarmonyVersion(installedSdk), ...evidence };
  if (status === 'NOT_LISTED')
    throw errorWithCode(`华为官网当前未列出目标 ${raw}。发布总表中的最高 SDK 版本为 ${evidence.latestListedSdk}。请选择已发布的升级目标。`,
      'TARGET_VERSION_NOT_LISTED', details);
  throw errorWithCode(`暂时无法核实目标 ${raw} 的发布状态。请稍后重试或选择已核实的目标。`,
    'TARGET_RELEASE_UNVERIFIED', details);
}

export function inspectSdkCompatibility(installed, resolution) {
  const { target, targetResolution, exactStage } = resolution;
  const compare = exactStage ? compareHarmonyVersions : compareConfigurationVersions;
  const targetVersion = targetResolution.input ?? targetResolution.sdkVersion;
  if (compare(installed, target) >= 0) return { status: 'COMPATIBLE', targetVersion };
  const installedVersion = canonicalHarmonyVersion(installed);
  const requiredVersion = canonicalHarmonyVersion(target, exactStage);
  return { status: 'TOO_OLD', targetVersion, installedVersion, requiredVersion,
    message: `当前 HarmonyOS SDK 为 ${installedVersion}。目标 ${requiredVersion} 需要不低于目标的 HarmonyOS SDK。`
      + '请前往华为官方下载中心下载并安装符合要求的 DevEco Studio，选用覆盖目标的 HarmonyOS SDK 后重新检查环境。'
      + ' https://developer.huawei.com/consumer/cn/download/' };
}
