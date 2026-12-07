"""UI 领域 Skill 的结构与知识边界契约。"""

from __future__ import annotations

from dataclasses import dataclass
import json
from pathlib import Path
import re


@dataclass(frozen=True)
class CheckResult:
    name: str
    passed: bool
    detail: str


def _result(name: str, passed: bool, detail: str) -> CheckResult:
    return CheckResult(name, passed, detail)


def run(root: Path) -> list[CheckResult]:
    skill = root / "SKILL.md"
    text = skill.read_text(encoding="utf-8")
    match = re.match(r"\A---\n(.*?)\n---\n", text, re.DOTALL)
    keys = set()
    if match:
        keys = {
            line.split(":", 1)[0].strip()
            for line in match.group(1).splitlines()
            if ":" in line and not line.startswith((" ", "\t"))
        }

    broken: list[str] = []
    link_re = re.compile(r"\[[^\]]+\]\(([^)]+)\)")
    markdown = [skill, *sorted((root / "domains").rglob("*.md")),
                *sorted((root / "references").rglob("*.md"))]
    for source in markdown:
        for raw in link_re.findall(source.read_text(encoding="utf-8")):
            target = raw.split("#", 1)[0]
            if target and "://" not in target and not target.startswith("$"):
                if not (source.parent / target).resolve().exists():
                    broken.append(f"{source.relative_to(root)} -> {raw}")

    required = [
        "domains/size-layout.md", "domains/window-form.md", "domains/avoid-area.md",
        "domains/fold-form.md", "domains/orientation.md", "domains/global-adaptation.md",
        "references/hifi-html.md", "references/device-matrix.md",
    ]
    missing = [path for path in required if not (root / path).exists()]
    scenario_index = root / "references" / "scenarios.md"
    scenario_domains = [
        "布局适配", "安全区与键盘避让", "折叠形态与折痕",
        "方向与旋转", "用户偏好适配", "窗口形态",
    ]
    scenario_docs = [root / "references" / "scenarios" / name for name in [
        "size-layout.md", "avoid-area.md", "fold-form.md",
        "orientation.md", "global-adaptation.md", "window-form.md",
    ]]
    scenario_text = scenario_index.read_text(encoding="utf-8") if scenario_index.exists() else ""
    scenario_rows = [line for line in scenario_text.splitlines() if line.startswith("| ") and not line.startswith("|---")]
    scenario_contract_ok = (
        scenario_index.exists()
        and all(scenario_text.count(f"## {domain}") == 1 for domain in scenario_domains)
        and all(path.exists() for path in scenario_docs)
        and len(scenario_rows) >= 7
        and not any("相机页面异常" in line or "flutter" in line.lower() for line in scenario_rows)
    )
    multi_root_rows: list[str] = []
    unreviewed_blank_rows: list[str] = []
    for scenario_doc in scenario_docs:
        if not scenario_doc.exists():
            continue
        primary = scenario_doc.read_text(encoding="utf-8").split("## 与域资料的关系", 1)[0]
        for line in primary.splitlines():
            if not line.startswith("| ") or line.startswith("|---") or line.startswith("| 现象 |"):
                continue
            cells = [cell.strip() for cell in line.strip("|").split("|")]
            if len(cells) < 4:
                continue
            ids = re.findall(r"`([a-z]+-\d+)`", cells[1])
            if len(ids) > 1:
                multi_root_rows.append(cells[0])
            if not cells[1] and not cells[2]:
                if "待确认" not in cells[3]:
                    unreviewed_blank_rows.append(cells[0])
    scenario_consistency_ok = (
        not multi_root_rows
        and not unreviewed_blank_rows
    )
    behavior = json.loads((root / "evals" / "behavior" / "cases.json").read_text(encoding="utf-8"))
    missing_behavior_resources = [
        f"{case.get('id')} -> {resource}"
        for case in behavior
        for resource in case.get("required_resources", [])
        if not (root / resource).exists()
    ]
    forbidden_paths = [
        "scripts", "scripts/install-to-project.py", "scripts/project-scan.py",
        "scripts/task-ledger.py", "scripts/validate-state.py", "scripts/render-report.py",
        "assets/report", "references/task-ledger.md", "references/verification.md",
        "references/reporting.md", "references/route-map.md", "references/page-inventory.md",
    ]
    present_forbidden_paths = [path for path in forbidden_paths if (root / path).exists()]
    forbidden_refs = [
        "$OM/decisions.json", "scripts/project-scan.py", "references/task-ledger.md",
        "references/verification.md", "references/reporting.md", "references/route-map.md",
        "harmonyos-workflow-multi/",
    ]
    all_text = "\n".join(path.read_text(encoding="utf-8") for path in markdown)
    leaked_refs = [token for token in forbidden_refs if token in all_text]
    root_cause_routing_ok = (
        "→ 必要 domain 段落 → 必要案例/资产（资料不足时再补充历史根因）" in text
        and "只有现有场景和分析无法满足用户目标" in text
        and "它不是默认入口" in text
        and "领域文件给出决策入口；需要详细根因时" not in text
    )
    return [
        _result("frontmatter", keys == {"name", "description"}, f"字段={sorted(keys)}"),
        _result("markdown-links", not broken, "无坏链" if not broken else "; ".join(broken)),
        _result("domain-assets", not missing, "完整" if not missing else f"缺失={missing}"),
        _result(
            "scenario-index",
            scenario_contract_ok,
            "六个原生领域与场景文档完整"
            if scenario_contract_ok
            else "场景索引未对齐六个原生领域或混入非本 Skill 条目",
        ),
        _result(
            "scenario-consistency",
            scenario_consistency_ok,
            "多根因已分行，空白方案均标明待确认"
            if scenario_consistency_ok
            else f"多根因行={multi_root_rows}; 未标明待确认的空白={unreviewed_blank_rows}",
        ),
        _result(
            "behavior-resources",
            not missing_behavior_resources,
            "完整" if not missing_behavior_resources else "; ".join(missing_behavior_resources),
        ),
        _result(
            "knowledge-boundary",
            not present_forbidden_paths and not leaked_refs,
            "只包含知识、引用和代码资产"
            if not present_forbidden_paths and not leaked_refs
            else f"路径={present_forbidden_paths}, 引用={leaked_refs}",
        ),
        _result(
            "direct-task-semantics",
            "诊断、修复明确的局部布局问题" in text
            and "只读取当前问题的目标页面" in text,
            "局部任务可直接处理",
        ),
        _result(
            "root-cause-routing",
            root_cause_routing_ok,
            "根因资料仅按需补读，不作为默认入口"
            if root_cause_routing_ok
            else "SKILL 仍把根因资料放在默认阅读链路中",
        ),
    ]
