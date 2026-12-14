"""H5 多设备 Skill 的结构、路由、引用与用例契约。"""

from __future__ import annotations

from dataclasses import dataclass
import json
from pathlib import Path
import re

SKILL_BYTES_BUDGET = 16 * 1024
SCENES = [f"H5-{n:02d}" for n in range(1, 10)]
MODES = {"H5_ONLY", "ARKTS_ONLY", "HYBRID", "INSUFFICIENT"}

# description 只写通用类别，不写具体页面类型。
DESCRIPTION_BANNED = re.compile(r"登录页|注册页|营销页|活动页|引导页|设置页")

# 已修复过的缺陷写法，出现即视为回归。
REGRESSIONS = {
    # 完成状态统一为“H5 侧已完成，原生侧待接入”。
    "old completion wording": re.compile(r"Web 侧已完成"),
    # 版本只能作为出处，不能写成决策条件里的“某版本默认”。
    "version baked into decision rule": re.compile(r"\d+\.\d+(?:\.\d+)?\s*默认"),
}


@dataclass(frozen=True)
class CheckResult:
    name: str
    passed: bool
    detail: str


def _result(name: str, passed: bool, detail: str) -> CheckResult:
    return CheckResult(name, passed, detail)


def _frontmatter(text: str) -> dict[str, str]:
    match = re.match(r"\A---\n(.*?)\n---\n", text, re.DOTALL)
    if not match:
        return {}
    fields: dict[str, str] = {}
    for line in match.group(1).splitlines():
        if ":" in line and not line.startswith((" ", "\t")):
            key, value = line.split(":", 1)
            fields[key.strip()] = value.strip()
    return fields


def _find(root: Path, name: str) -> Path | None:
    for base in (root, root / "references", root / "assets" / "responsive-shell", root / "evals"):
        if (base / name).exists():
            return base / name
    return None


def _check_refs(root: Path, markdown: list[Path]) -> tuple[list[str], list[str]]:
    broken: list[str] = []
    anchors: list[str] = []
    ref_re = re.compile(r"`((?:references|assets|evals)/[\w./-]+|[\w-]+\.(?:md|css|html|py))`")
    anchor_re = re.compile(r"`((?:references/)?[\w-]+\.md)`(?:\s*的)?\s*“([^”]+)”")
    for source in markdown:
        text = source.read_text(encoding="utf-8")
        for ref in ref_re.findall(text):
            target = root / ref if "/" in ref else _find(root, ref)
            if target is None or not target.exists():
                broken.append(f"{source.relative_to(root)} -> {ref}")
        for file_name, heading in anchor_re.findall(text):
            target = _find(root, Path(file_name).name)
            if target is None or heading not in target.read_text(encoding="utf-8"):
                anchors.append(f"{source.relative_to(root)} -> {file_name}“{heading}”")
    return broken, anchors


def _check_routing(root: Path, text: str) -> list[CheckResult]:
    rows = re.findall(r"^\| `(H5-\d+)`[^|]*\|[^|]*\|([^|]*)\|", text, re.M)
    routed = {scene for scene, _ in rows}
    missing = [scene for scene in SCENES if scene not in routed]
    bad_files = [
        f"{scene} -> {ref}"
        for scene, cell in rows
        for ref in re.findall(r"`(references/[\w.-]+\.md)`", cell)
        if not (root / ref).exists()
    ]
    return [
        _result("scene-routing", not missing, "H5-01..H5-09 都在路由表" if not missing else f"缺路由={missing}"),
        _result("routing-files", not bad_files, "路由表的必读资源都存在" if not bad_files else "; ".join(bad_files)),
    ]


def _check_cases(root: Path) -> list[CheckResult]:
    source = (root / "references" / "test-prompts.md").read_text(encoding="utf-8")
    cases = json.loads((root / "evals" / "behavior" / "cases.json").read_text(encoding="utf-8"))
    ids = [case["id"] for case in cases]
    duplicates = sorted({case_id for case_id in ids if ids.count(case_id) > 1})

    numbering_errors: list[str] = []
    for section in re.split(r"^## ", source, flags=re.M)[1:]:
        title = section.split("\n", 1)[0].strip()
        numbers = [int(n) for n in re.findall(r"^(\d+)\. ", section, re.M)]
        if numbers and numbers != list(range(1, len(numbers) + 1)):
            numbering_errors.append(title)

    prompts_md = [
        match
        for section in re.split(r"^## ", source, flags=re.M)
        if section.split("\n", 1)[0].strip() in {"应触发", "不应处理", "边界用例"}
        for match in re.findall(r"^\d+\. “(.+?)”", section, re.M)
    ]
    prompts_json = [case["prompt"] for case in cases if "prompt" in case]
    in_sync = prompts_md == prompts_json

    triggers = [c for c in cases if c["id"].startswith("trigger-")]
    # “主场景按首个错误约束选择”这类用例考查选择过程，不固定场景。
    no_scene = [c["id"] for c in triggers
                if c.get("primary_scene") not in SCENES and "主场景按" not in c["expected"]]
    bad_modes = [c["id"] for c in cases for mode in c.get("expected_input_mode", []) if mode not in MODES]
    covered = {c.get("primary_scene") for c in triggers}
    uncovered = [scene for scene in SCENES if scene not in covered]
    negatives = [c for c in cases if not c["should_trigger"]]

    return [
        _result("case-ids", not duplicates, "ID 唯一" if not duplicates else f"重复={duplicates}"),
        _result("case-numbering", not numbering_errors,
                "各节编号连续" if not numbering_errors else f"编号不连续={numbering_errors}"),
        _result("case-sync", in_sync,
                f"{len(prompts_json)} 条提示词与 test-prompts.md 一致" if in_sync
                else "cases.json 与 test-prompts.md 不一致，运行 evals/sync_cases.py"),
        _result("case-primary-scene", not no_scene,
                "应触发用例都有合法主场景" if not no_scene else f"缺主场景={no_scene}"),
        _result("case-input-mode", not bad_modes, "输入模式合法" if not bad_modes else f"非法={bad_modes}"),
        _result("scene-coverage", not uncovered,
                "H5-01..H5-09 均有主场景用例" if not uncovered else f"未覆盖={uncovered}"),
        _result("negative-cases", len(negatives) >= 5, f"不应触发用例 {len(negatives)} 条"),
    ]


def run(root: Path) -> list[CheckResult]:
    skill = root / "SKILL.md"
    text = skill.read_text(encoding="utf-8")
    size = len(text.encode("utf-8"))
    fields = _frontmatter(text)
    markdown = [skill, *sorted((root / "references").glob("*.md"))]
    broken, anchors = _check_refs(root, markdown)

    all_text = "\n".join(path.read_text(encoding="utf-8") for path in markdown)
    regressions = [name for name, pattern in REGRESSIONS.items() if pattern.search(all_text)]
    banned = DESCRIPTION_BANNED.findall(fields.get("description", ""))

    return [
        _result("frontmatter", {"name", "description"} <= set(fields), f"字段={sorted(fields)}"),
        _result("skill-size", size <= SKILL_BYTES_BUDGET, f"SKILL.md {size} 字节，预算 {SKILL_BYTES_BUDGET}"),
        _result("description-generic", not banned,
                "description 不含具体页面类型" if not banned else f"出现={sorted(set(banned))}"),
        *_check_routing(root, text),
        _result("file-references", not broken, "无坏引用" if not broken else "; ".join(broken)),
        _result("section-anchors", not anchors, "“章节”锚点都存在" if not anchors else "; ".join(anchors)),
        _result("known-regressions", not regressions, "无已修复缺陷回归" if not regressions else f"回归={regressions}"),
        *_check_cases(root),
    ]
