import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { exists } from '../io/fs-utils.mjs';
import { samePath } from './paths.mjs';

function productInfoFile(root) {
  return firstExisting([path.join(root, 'product-info.json'), path.join(root, 'Resources', 'product-info.json'),
    path.join(root, 'bin', 'product-info.json')]);
}

async function homeFromSdk(sdkRoot) {
  const physicalParent = path.dirname(await realpath(sdkRoot));
  const inputParent = await realpath(path.dirname(path.resolve(sdkRoot)));
  // An IDE may mount another installation's SDK at its own sdk directory.
  if (!samePath(physicalParent, inputParent) && path.basename(sdkRoot).toLowerCase() === 'sdk'
    && await productInfoFile(inputParent)) return inputParent;
  return physicalParent;
}

export async function resolveDevEcoHome(sdkRoot, supplied = null, env = process.env) {
  const input = path.resolve(supplied || env.DEVECO_HOME || await homeFromSdk(sdkRoot));
  let root;
  try { root = await realpath(input); }
  catch (error) { if (error.code === 'ENOENT') return input; throw error; }
  if (/\.app$/i.test(root) || /\.app$/i.test(input)) {
    const contents = path.join(root, 'Contents');
    if (await exists(contents)) return realpath(contents);
  }
  return root;
}

export async function readProductInfo(root, platform = process.platform) {
  const file = await productInfoFile(root);
  if (!file) return null;
  try {
    const data = JSON.parse(await readFile(file, 'utf8'));
    const os = platform === 'win32' ? 'Windows' : platform === 'darwin' ? 'macOS' : 'Linux';
    const launch = Array.isArray(data.launch) ? data.launch.find(item => item.os === os) ?? data.launch[0] : null;
    return { file, name: data.name ?? null, version: data.version ?? null, buildNumber: data.buildNumber ?? null,
      java: launch?.javaExecutablePath ? path.resolve(path.dirname(file), launch.javaExecutablePath) : null };
  } catch { return { file, name: null, version: null, buildNumber: null, java: null }; }
}

export function executableNames(base, platform) {
  if (platform !== 'win32') return [base];
  return ['java', 'hdc', 'Emulator'].includes(base) ? [`${base}.exe`, base] : [`${base}.cmd`, `${base}.bat`, `${base}.exe`, base];
}

export async function firstExisting(candidates) {
  for (const file of candidates.filter(Boolean)) if (await exists(file)) return file;
  return null;
}

export async function discoverDevEcoTools(root, productInfo, platform = process.platform) {
  const tool = (directory, base) => firstExisting(executableNames(base, platform).map(name => path.join(root, directory, name)));
  return {
    java: await firstExisting([productInfo?.java,
      ...executableNames('java', platform).map(name => path.join(root, 'jbr', 'Contents', 'Home', 'bin', name)),
      ...executableNames('java', platform).map(name => path.join(root, 'jbr', 'bin', name))]),
    hvigorw: await tool(path.join('tools', 'hvigor', 'bin'), 'hvigorw'),
    ohpm: await tool(path.join('tools', 'ohpm', 'bin'), 'ohpm'),
    emulator: await tool(path.join('tools', 'emulator'), 'Emulator'),
  };
}
