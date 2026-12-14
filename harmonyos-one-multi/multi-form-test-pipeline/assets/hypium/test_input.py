"""按测试侧契约（onemulti.test-input/v1）探测并校验 run 级 test-input.json。

契约由测试侧定义并拥有：文件位于 <run>/workflow-input/test-input.json，
issueIds 为权威测试范围，decisions/routeMap 为相对工程根的文件地址。
缺失或不正确一律视为没有——调用方走现状路，行为零变化。
"""
import json
from pathlib import Path

SCHEMA_VERSION = "onemulti.test-input/v1"


def load_test_input(run_dir):
    """返回 (manifest | None, reason | None)；reason 仅在文件在场但不正确时给出。

    合法 manifest 满足：schema_version 认识；issueIds 非空不重复且全是字符串；
    decisions/routeMap 地址按工程根（run 位于 <工程>/.onemulti/output/ 下）解析到真实文件；
    issueIds 都能在 decisions 文件的 issues 里找到。任一不满足即不正确。
    """
    path = Path(run_dir) / "workflow-input" / "test-input.json"
    if not path.is_file():
        return None, None
    try:
        doc = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError) as exc:
        return None, "test-input.json 无法解析：{}".format(exc)
    if not isinstance(doc, dict) or doc.get("schema_version") != SCHEMA_VERSION:
        return None, "test-input.json schema_version 缺失或不认识"
    issue_ids = doc.get("issueIds")
    if (not isinstance(issue_ids, list) or not issue_ids
            or any(not isinstance(x, str) or not x.strip() for x in issue_ids)
            or len(set(issue_ids)) != len(issue_ids)):
        return None, "test-input.json issueIds 缺失、为空或重复"
    project_root = Path(run_dir).parent.parent.parent
    resolved = {}
    for key in ("decisions", "routeMap"):
        ref = doc.get(key)
        if not isinstance(ref, str) or not ref.strip():
            return None, "test-input.json {} 地址缺失".format(key)
        resolved[key] = project_root / ref
        if not resolved[key].is_file():
            return None, "test-input.json {} 地址按工程根解析失败：{}".format(key, resolved[key])
    try:
        decisions = json.loads(resolved["decisions"].read_text(encoding="utf-8-sig"))
    except (OSError, ValueError) as exc:
        return None, "test-input.json 指向的 decisions 文件无法解析：{}".format(exc)
    issues = decisions.get("issues") if isinstance(decisions, dict) else None
    if not isinstance(issues, list):
        return None, "test-input.json 指向的 decisions 文件缺少 issues 数组"
    known = {i.get("issueId") for i in issues if isinstance(i, dict)}
    unknown = sorted(x for x in issue_ids if x not in known)
    if unknown:
        return None, "test-input.json issueIds 在 decisions 文件中找不到：" + ", ".join(unknown)
    return dict(issueIds=list(issue_ids), decisions=resolved["decisions"],
                routeMap=resolved["routeMap"]), None
