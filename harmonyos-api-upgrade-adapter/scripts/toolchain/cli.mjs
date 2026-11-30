#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { parseArgs, requireString, booleanArg } from '../shared/format/args.mjs';
import { isMainModule } from '../shared/platform/entrypoint.mjs';
import { runBuild } from './build.mjs';
import { archiveFromReceipt, checkBeforeTrials, checkPhaseInputs, checkPhaseSigning, validatePhaseArchive } from '../runtime/phase-archive.mjs';

const usage = 'build --project <工程> --environment <inspect-environment输出JSON> --evidence-dir <目录> [--skip-install] [--inputs <输入文件数组JSON>] [--artifacts <产物文件数组JSON>] [--phase-archive <阶段配置JSON>] [--rn-bundle <RN打包配置JSON>] -- <Hvigor独立参数>\n用户明确选择跳过依赖安装时使用 --skip-install。阶段包及 RN 打包取证需要 inputs 和 artifacts。RN 打包取证验证实际命令与 HAP 中的 bundle 字节。';
export async function main(argv) {
  if (!argv.length || ['help', '--help', '-h'].includes(argv[0])) return { usage };
  if (argv[0] !== 'build') throw new Error('未知构建取证命令');
  const separator = argv.indexOf('--');
  if (separator < 0) throw new Error('需要 -- 分隔 Hvigor 参数');
  const args = parseArgs(argv.slice(1, separator));
  const environment = JSON.parse((await readFile(requireString(args, 'environment'), 'utf8')).replace(/^\ufeff/, ''));
  const files = async key => args[key] === undefined ? undefined : JSON.parse((await readFile(requireString(args, key), 'utf8')).replace(/^\ufeff/, ''));
  const project = requireString(args, 'project');
  const inputFiles = await files('inputs'), artifactFiles = await files('artifacts');
  const archive = await files('phase-archive'), rnBundle = await files('rn-bundle');
  if (archive !== undefined) {
    validatePhaseArchive(archive);
    if (!inputFiles?.length || !artifactFiles?.length) throw new Error('阶段构建需要 --inputs 和 --artifacts');
    await checkPhaseSigning(project, archive);
    await checkPhaseInputs(inputFiles, archive);
    await checkBeforeTrials(archive);
  }
  const result = await runBuild({ project, environment, evidenceDirectory: requireString(args, 'evidence-dir'),
    args: argv.slice(separator + 1), inputFiles, artifactFiles, rnBundle, skipInstall: booleanArg(args['skip-install']) });
  if (archive === undefined || result.status !== 'BUILD_SUCCEEDED') return result;
  try {
    const archived = await archiveFromReceipt(result.receiptPath, archive);
    return { ...result, archive: { status: 'ARCHIVED', phase: archive.phase, directory: archive.packagesDirectory,
      rawIdentity: archived.rawIdentity } };
  } catch (error) {
    return { ...result, archive: { status: 'BLOCKED', phase: archive.phase, reason: error.message } };
  }
}
if (isMainModule(import.meta.url)) main(process.argv.slice(2)).then(result => {
  const ok = (!result.status || result.status === 'BUILD_SUCCEEDED') && result.archive?.status !== 'BLOCKED' &&
    (!result.bundle || result.rnBundle?.status === 'VERIFIED');
  console.log(JSON.stringify({ ok, result }, null, 2));
  if (!ok) process.exitCode = 1;
}).catch(error => { console.error(error.message); process.exitCode = 1; });
