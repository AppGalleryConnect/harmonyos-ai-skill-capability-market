import { fileURLToPath } from 'node:url';

// Separate locks avoid silently changing versions after an installation failure.
export function environmentProfile(platform = process.platform, arch = process.arch) {
  const id = `${platform}-${arch}`;
  const lock = {
    'darwin-x64': 'requirements-macos-x64.txt',
    'darwin-arm64': 'requirements-lock.txt',
    'win32-x64': 'requirements-lock.txt',
  }[id];
  return lock ? { id, requirementsFile: fileURLToPath(new URL(lock, import.meta.url)) } : null;
}

// xdevice is distributed as a pure-Python sdist. Native dependencies still need wheels.
export function binaryOnlyPackages(names) {
  return [...names].filter(name => name !== 'xdevice').join(',');
}
