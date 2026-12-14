"""子进程输出净化：关闭 CLI 颜色并剥离 ANSI 转义，供流程脚本解析使用。

devecocli 等 Node CLI 在 stdout 为管道时仍输出颜色码，会污染
prepare-device 的表格解析和 preflight 的许可消息匹配。所有
执行外部 CLI 的脚本统一通过 child_env() 传环境、strip_ansi()
清洗输出，两层防御缺一不可。
"""

from __future__ import annotations

import os
import re

ANSI_ESCAPE_RE = re.compile(
    r"\x1b(?:\[[0-9;?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\))"
)


def strip_ansi(text: str | None) -> str:
    if not text:
        return ""
    return ANSI_ESCAPE_RE.sub("", text)


def child_env() -> dict[str, str]:
    env = os.environ.copy()
    env["NO_COLOR"] = "1"
    env.pop("FORCE_COLOR", None)
    return env
