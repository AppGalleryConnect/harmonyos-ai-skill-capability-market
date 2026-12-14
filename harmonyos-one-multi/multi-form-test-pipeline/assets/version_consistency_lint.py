# -*- coding: utf-8 -*-
"""version_consistency_lint.py —— skill 版本记账一致性门禁（v2.2.75）

动机（两次手工记账翻车实证）：
- SKILL.md metadata.version 漂移在 2.2.57（实际内容 2.2.68，跨 11 个版本无人发现）；
- id_probe 的 v2.2.69 特性只写在文件 docstring、未进 CHANGELOG/SKILL（跨线合并时
  才暴露漏账）。
调优不变量要求「每次改动：升版本 → CHANGELOG 条目 → SKILL 版本与 footer」——
三处手工同步靠自觉必失手，本脚本机械对账。

检查项：
  A（硬）：SKILL.md frontmatter metadata.version == CHANGELOG.md 首个 "## vX" 条目
  B（硬）：SKILL.md footer「*本文档版本 X」== 同上
  C（软告警）：skill 目录名版本 vs 内容版本（目录内升版是本仓惯例——目录名=发布
     打包基线，内容可超前；仅提示「该出包了」）
  UX 判定规则由外部 ux-judge 维护，不在本仓检查其内部版本。

用法：python assets/version_consistency_lint.py [--skill-root <skill根目录>]
退出码：0=一致；1=硬失配（另有软告警打印）。
"""

import argparse
import json
import os
import re
import sys

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def check(skill_root: str) -> int:
    skill_md = os.path.join(skill_root, "SKILL.md")
    changelog = os.path.join(skill_root, "CHANGELOG.md")
    for p in (skill_md, changelog):
        if not os.path.isfile(p):
            print(f"VERSION_LINT_FAIL: 缺 {p}")
            return 1

    s = open(skill_md, encoding="utf-8").read()
    c = open(changelog, encoding="utf-8").read()

    m_meta = re.search(r"^metadata:.*?^\s+version:\s*([\d.]+)", s, re.M | re.S)
    m_foot = re.search(r"\*本文档版本\s*([\d.]+)", s)
    m_cl = re.search(r"^## v([\d.]+)", c, re.M)
    fails, warns = [], []
    if not m_meta:
        fails.append("SKILL.md 无 metadata.version")
    if not m_foot:
        fails.append("SKILL.md 无 footer 版本行（*本文档版本 X）")
    if not m_cl:
        fails.append("CHANGELOG.md 无版本条目")
    if fails:
        for f in fails:
            print(f"VERSION_LINT_FAIL: {f}")
        return 1

    v_meta, v_foot, v_cl = m_meta.group(1), m_foot.group(1), m_cl.group(1)
    if v_meta != v_cl:
        fails.append(f"SKILL.md metadata.version={v_meta} ≠ CHANGELOG 顶条目 v{v_cl}")
    if v_foot != v_cl:
        fails.append(f"SKILL.md footer 版本 {v_foot} ≠ CHANGELOG 顶条目 v{v_cl}")

    # C：目录名 vs 内容（惯例：目录=发布基线，内容可超前 → 软告警）
    dname = os.path.basename(os.path.normpath(skill_root))
    m_dir = re.search(r"v([\d.]+)$", dname)
    if m_dir:
        dv, cv = tuple(int(x) for x in m_dir.group(1).split(".")), \
                 tuple(int(x) for x in v_cl.split("."))
        if dv < cv:
            warns.append(f"目录名 {dname} 落后内容版本 v{v_cl}（目录内升版惯例——该出包了）")
        elif dv > cv:
            fails.append(f"目录名 v{m_dir.group(1)} 超前内容 v{v_cl}（CHANGELOG 漏记？）")

    for w in warns:
        print(f"VERSION_LINT_WARN: {w}")
    if fails:
        for f in fails:
            print(f"VERSION_LINT_FAIL: {f}")
        return 1
    print(f"VERSION_LINT_OK: metadata=footer=CHANGELOG=v{v_cl}；UX 规则版本由外部依赖回执记录")
    return 0


def main():
    ap = argparse.ArgumentParser(description="skill 版本记账一致性门禁")
    ap.add_argument("--skill-root", default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    sys.exit(check(ap.parse_args().skill_root))


if __name__ == "__main__":
    main()
