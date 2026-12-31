import path from 'node:path';
import { getHeapStatistics } from 'node:v8';
import { runProcess } from '../../shared/platform/process.mjs';
import { portablePath } from '../../shared/platform/paths.mjs';

const depth = 100;
const MiB = 1024 * 1024;
// Leave room for both the flattened JSON string and the decoded object tree.
const moduleLimit = Math.min(128 * MiB, Math.floor(getHeapStatistics().heap_size_limit / 12));
const invalidOutput = '输出不完整或格式无效';
const limitExceeded = '输出超过内存保护上限';
const invalid = () => { throw new Error(invalidOutput); };
const record = value => value && typeof value === 'object' && !Array.isArray(value);

// Frame one object at a time. JSON.parse validates its contents, while we validate
// the surrounding array, including delimiters and EOF. OHPM can log before '['.
function moduleReader(consume) {
  let phase = 'prefix', nesting = 0, quoted = false, escaped = false;
  let text = '', bytes = 0, tokens = 0, ansi = '';
  function append(part) {
    bytes += Buffer.byteLength(part);
    if (bytes > moduleLimit) throw new Error(limitExceeded);
    text += part;
  }
  function write(chunk) {
    // A colour escape can straddle two pipe reads.
    if (ansi || chunk.includes('\x1b')) {
      chunk = (ansi + chunk).replace(/\x1b\[[0-9;]*m/g, '');
      ansi = chunk.match(/\x1b(?:\[[0-9;]*)?$/)?.[0] ?? '';
      if (ansi.length > 64) invalid();
      if (ansi) chunk = chunk.slice(0, -ansi.length);
    }
    let start = 0;
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (!nesting) {
        if (phase === 'log') {
          if (c === '\n') phase = 'prefix';
        } else if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\uFEFF') continue;
        else if (phase === 'prefix') phase = c === '[' ? 'module' : 'log';
        else if (phase === 'module' && c === '{') {
          start = i;
          nesting = 1;
        } else if (phase === 'separator' && c === ',') phase = 'module';
        else if (phase === 'separator' && c === ']') phase = 'done';
        else invalid();
        continue;
      }
      if (quoted) {
        if (escaped) escaped = false;
        else if (c === '\\') escaped = true;
        else if (c === '"') quoted = false;
        continue;
      }
      if (c === '"') quoted = true;
      // Also bound compact inputs such as arrays of millions of tiny values.
      if (c === '{' || c === '[' || c === ',') {
        if (++tokens > moduleLimit / 64) throw new Error(limitExceeded);
        if (c !== ',' && ++nesting > 512) invalid();
      } else if ((c === '}' || c === ']') && --nesting === 0) {
        append(chunk.slice(start, i + 1));
        consume(JSON.parse(text));
        text = '';
        bytes = tokens = 0;
        phase = 'separator';
      }
    }
    if (nesting) append(chunk.slice(start));
  }
  return { write, complete: () => phase === 'done' && !ansi };
}

// The CLI reports absolute archive paths, whereas the install lock uses file: relative to the project.
export async function checkWithOhpm(root, command, expected, gaps) {
  const unavailable = reason => {
    gaps.push('OHPM 交叉校验不可用（' + reason + '），已保留依赖清单');
    return 'UNAVAILABLE';
  };
  if (!command) return 'UNAVAILABLE';
  try {
    const actual = new Set(), issues = new Set();
    let keyLength = 0;
    function remember(set, key) {
      if (set.has(key)) return;
      keyLength += key.length;
      if (keyLength > moduleLimit / 8 || actual.size + issues.size >= 200_000) throw new Error(limitExceeded);
      set.add(key);
    }
    function visit(item, level, module) {
      if (item.faults?.length) remember(issues, module + ' 存在 OHPM 依赖异常');
      if (level >= depth) { remember(issues, module + ' 达到 OHPM 校验深度上限'); return; }
      if (item.dependencies !== undefined && !record(item.dependencies)) invalid();
      for (const [name, child] of Object.entries(item.dependencies ?? {})) {
        if (!record(child)) invalid();
        const version = String(child.version ?? '');
        const value = path.isAbsolute(version) ? 'file:' + portablePath(path.relative(root, version)) : version;
        remember(actual, module + ' → ' + name + '@' + value);
        visit(child, level + 1, module);
      }
    }
    const reader = moduleReader(item => {
      if (typeof item.realPath !== 'string' || !item.realPath || !record(item.dependencies)) invalid();
      visit(item, 0, portablePath(path.relative(root, item.realPath)) || '.');
    });
    const result = await runProcess(command, ['list', '--recursive', '--json', '--depth', String(depth)], {
      cwd: root, timeoutMs: 30000, detached: true, captureStdout: false, captureStderr: false,
      onOutput(chunk, stream) { if (stream === 'stdout') reader.write(chunk); },
    });
    if (result.timedOut) return unavailable('执行超时');
    if (result.errorCode === 'OUTPUT_WRITE_FAILED') return unavailable(result.error === limitExceeded ? limitExceeded : invalidOutput);
    if (result.errorCode || result.exitCode !== 0) return unavailable(result.errorCode ?? result.signal ?? '退出码 ' + result.exitCode);
    if (!reader.complete()) return unavailable(invalidOutput);

    // Never commit differences from a partial stream or expand them as function arguments.
    const before = gaps.length;
    for (const issue of issues) gaps.push(issue);
    for (const key of expected) if (!actual.has(key)) gaps.push('ohpm list 未列出 ' + key);
    for (const key of actual) if (!expected.has(key)) gaps.push('ohpm list 额外列出 ' + key);
    return gaps.length === before ? 'PASSED' : 'MISMATCH';
  } catch { return unavailable('无法执行校验'); }
}
