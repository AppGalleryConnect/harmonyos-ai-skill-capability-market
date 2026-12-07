"""按执行计划核对回执、成对证据及判定项；--require-complete用于最终完成门禁。"""
import argparse
import json
from pathlib import Path


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def local_file(root, name):
    if not isinstance(name, str) or not name:
        return False
    path = (root / name).resolve()
    return path.is_relative_to(root.resolve()) and path.is_file()


def audit(root, require_health=False):
    root = Path(root).resolve()
    plan = read_json(root / "execution-plan.json")
    if plan.get("requires_state_observation", True):
        raise ValueError("设备状态未确认，执行计划不可用")
    cases = plan.get("cases") or []
    if not cases:
        raise ValueError("执行计划为空")
    if __package__:
        from .health_cases import health_cases
    else:
        from health_cases import health_cases
    cases = [*cases, *({"caseId": c["caseId"]} for c in health_cases(root))]
    rows = []
    for entry in cases:
        cid = entry["caseId"]
        row = dict(caseId=cid, status="pending", problems=[])
        folder = root / "cases" / cid
        if not folder.resolve().is_relative_to((root / "cases").resolve()):
            raise ValueError("用例目录越界")
        try:
            case = read_json(folder / "case.json")
            if (case.get("caseId") or case.get("id")) != cid:
                raise ValueError("case.json身份与计划不一致")
            receipt = read_json(folder / "execution-receipt.json")
            if receipt.get("status") in ("blocked", "failed", "skipped"):
                row.update(status=receipt["status"], reason=receipt.get("reason", ""))
                if __package__:
                    from .issue_execution_plan import case_terminal
                else:
                    from issue_execution_plan import case_terminal
                closed, reason = case_terminal(root, case)
                row["closed"] = closed
                if not closed:
                    row["problems"].append(reason)
            elif receipt.get("status") != "executed":
                row["problems"].append("无有效执行终态")
            else:
                captures = read_json(folder / "captures.json")
                if not isinstance(captures, list) or not captures:
                    raise ValueError("没有执行证据")
                if receipt.get("capture_count") != len(captures):
                    raise ValueError("回执与捕获数量不一致")
                for cap in captures:
                    if not all(local_file(folder, cap.get(k)) for k in ("screenshot", "layout_tree")):
                        raise ValueError("截图或布局树缺失/越界")
                result = read_json(folder / "result.json")
                expected = {item if isinstance(item, str) else item.get("itemId") or item.get("id") for item in case.get("detectionItems", [])}
                expected.discard(None)
                actual = {item.get("item_id") for item in result.get("results", []) if item.get("verdict") in ("pass", "fail", "skip") and not item.get("interrupted")}
                missing = expected - actual
                if not expected:
                    raise ValueError("未声明判定项，无法核对完成")
                if missing:
                    raise ValueError("缺少有效判定项：" + ",".join(sorted(missing)))
                # 不能接受上一次执行留下的判定。
                evidence_time = (receipt.get("lifecycle") or {}).get("evidence_mtime_ns") or (folder / "execution-receipt.json").stat().st_mtime_ns
                if (folder / "result.json").stat().st_mtime_ns < evidence_time:
                    raise ValueError("判定早于本轮执行回执，需重新判定")
                row["status"] = "completed"
        except (OSError, ValueError, TypeError, KeyError) as exc:
            row["problems"].append(str(exc))
        rows.append(row)
    phase_path = root / "health-phase.json"
    phase = read_json(phase_path) if phase_path.exists() else {}
    health_complete = not require_health or phase.get("status") == "completed"
    return dict(complete=health_complete and all(r["status"] == "completed" or r.get("closed") for r in rows),
                health_phase=phase.get("status", "not_started"),
                planned=len(rows), completed=sum(r["status"] == "completed" or bool(r.get("closed")) for r in rows),
                cases=rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-dir", required=True)
    parser.add_argument("--require-complete", action="store_true")
    parser.add_argument("--require-health", action="store_true", help="要求末尾 Health 阶段（或明确关闭）已经闭环")
    args = parser.parse_args()
    result = audit(args.run_dir, args.require_health)
    target = Path(args.run_dir) / "execution-audit.json"
    target.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))
    if args.require_complete and not result["complete"]:
        raise SystemExit(1)

if __name__ == "__main__":
    main()
