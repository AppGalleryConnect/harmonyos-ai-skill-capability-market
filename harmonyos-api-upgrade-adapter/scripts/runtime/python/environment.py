"""Offline Python/environment checks. No package or interpreter downloads."""
import argparse
import importlib.metadata
import json
from pathlib import Path
import re
import sys
import platform

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, 'reconfigure'):
        stream.reconfigure(encoding='utf-8')

parser = argparse.ArgumentParser()
parser.add_argument('command', choices=['python', 'verify'])
parser.add_argument('requirements', nargs='?')
args = parser.parse_args()

try:
    result = dict(version=list(sys.version_info[:3]), executable=str(Path(sys.executable).resolve()),
                  baseExecutable=str(Path(getattr(sys, '_base_executable', sys.executable)).resolve()),
                  prefix=str(Path(sys.prefix).resolve()), platform=sys.platform,
                  arch={'amd64': 'x64', 'x86_64': 'x64', 'aarch64': 'arm64', 'arm64': 'arm64'}.get(platform.machine().lower(), platform.machine().lower()))
    if args.command == 'verify':
        if not (3, 12) <= sys.version_info[:2] <= (3, 13):
            raise RuntimeError('共享运行环境使用 Python 3.12 或 3.13')
        if sys.prefix == sys.base_prefix:
            raise RuntimeError('设备依赖必须位于独立虚拟环境')
        result['packages'] = {}
        for line in Path(args.requirements).read_text(encoding='utf-8').splitlines():
            if not line.strip() or line.lstrip().startswith('#'):
                continue
            match = re.fullmatch(r'([A-Za-z0-9_.-]+)==([A-Za-z0-9_.+!-]+)', line.strip())
            if not match:
                raise ValueError('锁文件必须使用精确包版本')
            name, expected = match.groups()
            actual = importlib.metadata.version(name)
            if actual != expected:
                raise RuntimeError(f'{name}: 需要 {expected}，实际 {actual}')
            result['packages'][name] = actual
        from hypium import UiDriver
        import PIL
        if not callable(UiDriver):
            raise RuntimeError('Hypium UiDriver 不可用')
        if 'cryptography' in result['packages']:
            import cryptography
            import paramiko
    print(json.dumps(result, ensure_ascii=False))
except Exception as error:
    print(f'{type(error).__name__}: {error}', file=sys.stderr)
    sys.exit(2)
