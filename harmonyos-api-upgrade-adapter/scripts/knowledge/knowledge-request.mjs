import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

export async function callKnowledge(operation, args) {
  const script = fileURLToPath(new URL(`./harmonyos-${operation}-documents.mjs`, import.meta.url));
  const { stdout } = await run(process.execPath, [script, ...args, '--json', '--timeout', '10'],
    { windowsHide: true, timeout: 12000, maxBuffer: 8 * 1024 * 1024 });
  const { resultList } = JSON.parse(stdout);
  if (!Array.isArray(resultList)) throw new Error('MCP 响应缺少 resultList');
  return resultList;
}
