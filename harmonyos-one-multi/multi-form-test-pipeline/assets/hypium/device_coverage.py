# -*- coding: utf-8 -*-
"""device_coverage.py —— 设备类型覆盖检查与提醒（v2.2.77）

职责：
  --pre    执行前：读 02-test-cases.json 统计用例所需设备类型，探测在线设备，
           打印「需连接提醒」（缺什么类型·影响多少用例）+ 已覆盖类型清单
  --post   执行后：读 03-ux-health-report.json 统计未执行的设备类型分用例，
           打印「补充执行提醒」（请连接 XX 设备后重跑，可恢复 N 例）
  --sn     在线设备探测（缺省 hdc 自动）

设备类型词表（四大主类型）：
  phone=直板机 | foldable=折叠屏（wide阔折/standard普折/small小折）| trifold=三折叠 | tablet=平板
"""
import argparse
import json
import os
import re
import subprocess
import sys

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

DEVICE_TYPE_CN = {
    "phone": "直板机", "foldable": "折叠屏", "trifold": "三折叠", "tablet": "平板",
}
FOLD_FAMILY_CN = {"wide": "阔折叠", "standard": "普通折叠", "small": "小折叠"}


def hdc_list():
    r = subprocess.run(["hdc", "list", "targets"], capture_output=True, text=True,
                       timeout=15, encoding="utf-8", errors="replace")
    return [l.strip() for l in (r.stdout or "").splitlines()
            if l.strip() and "Empty" not in l and "[" not in l]


def probe_classify(sn):
    """轻量分类：调 device_gate.probe_device（含 registry）。"""
    try:
        sys.path.insert(0, os.path.join(os.path.dirname(__file__)))
        import device_gate as dg
        r = dg.probe_device(sn)
        return r.get("class", "unknown"), r.get("fold_family")
    except Exception:
        return "unknown", None


def collect_required(run_dir):
    """从 02-test-cases.json 收集用例所需设备类型。"""
    cases_file = os.path.join(run_dir, "02-test-cases.json")
    if not os.path.isfile(cases_file):
        return {}
    with open(cases_file, encoding="utf-8") as f:
        d = json.load(f)
    need = {}
    for c in d.get("adaptTestCases", []) + d.get("uxHealthTestCases", []):
        form = c.get("form", "phone")
        need.setdefault(form, []).append(c["id"])
    return need


def collect_executed(run_dir):
    """从 result.json 统计各设备类型已执行/未执行。"""
    import glob
    stats = {}
    for rf in glob.glob(os.path.join(run_dir, "cases", "*", "result.json")):
        with open(rf, encoding="utf-8") as f:
            r = json.load(f)
        cj = os.path.join(os.path.dirname(rf), "case.json")
        form = "phone"
        if os.path.isfile(cj):
            with open(cj, encoding="utf-8") as f:
                form = json.load(f).get("form", "phone")
        st = r.get("execution_status", "unknown")
        b = stats.setdefault(form, {"executed": [], "not_executed": []})
        if st == "executed":
            b["executed"].append(r.get("case_dir", "").split("/")[-1])
        else:
            b["not_executed"].append(r.get("case_dir", "").split("/")[-1])
    return stats


def pre_check(run_dir, sns=None):
    need = collect_required(run_dir)
    if not need:
        print("COVERAGE_WARN: 02-test-cases.json 不存在或无用例")
        return 0
    sns = sns or hdc_list()
    available = {}
    for sn in sns:
        cls, fam = probe_classify(sn)
        available.setdefault(cls, []).append(sn)
        if cls == "foldable" and fam:
            available.setdefault(f"foldable:{fam}", []).append(sn)
    print("=" * 60)
    print("【设备覆盖检查（执行前）】")
    print(f"  用例需求: ", end="")
    for form, cids in sorted(need.items()):
        cn = DEVICE_TYPE_CN.get(form, form)
        print(f"{cn}({len(cids)}例) ", end="")
    print()
    print(f"  在线设备: {', '.join(sns) if sns else '无'}")
    for cls, sn_list in sorted(available.items()):
        if cls.startswith("foldable:"):
            fam = cls.split(":")[1]
            print(f"    · {FOLD_FAMILY_CN.get(fam, fam)}: {', '.join(sn_list)}")
        else:
            print(f"    · {DEVICE_TYPE_CN.get(cls, cls)}: {', '.join(sn_list)}")
    missing = []
    for form, cids in sorted(need.items()):
        if form not in available and not any(k.startswith(form + ":") for k in available):
            missing.append((form, len(cids)))
    if missing:
        print(f"\n  ⚠️ 需连接以下设备类型（当前缺少）:")
        for form, n in missing:
            cn = DEVICE_TYPE_CN.get(form, form)
            print(f"    ❌ {cn}（{form}）—— 影响 {n} 例用例将 skip 不进分母")
        print(f"  💡 请连接后重跑 device_gate --apply 绑定设备")
    else:
        print(f"  ✅ 所需设备类型全部在线")
    print("=" * 60)
    return 1 if missing else 0


def post_check(run_dir, sns=None):
    stats = collect_executed(run_dir)
    if not stats:
        print("COVERAGE_WARN: 无 result.json 可分析")
        return 0
    print("=" * 60)
    print("【设备覆盖检查（执行后）】")
    total_recoverable = 0
    for form, b in sorted(stats.items()):
        cn = DEVICE_TYPE_CN.get(form, form)
        ex, ne = len(b["executed"]), len(b["not_executed"])
        status = "✅" if ne == 0 else "⚠️"
        print(f"  {status} {cn}: 已执行 {ex} 例" + (f"，未执行 {ne} 例" if ne else ""))
        if ne:
            total_recoverable += ne
            reasons = {}
            for cid in b["not_executed"][:5]:
                rf = os.path.join(run_dir, "cases", cid, "result.json")
                if os.path.isfile(rf):
                    r = json.load(open(rf, encoding="utf-8"))
                    reason = r.get("execution_status", "?")
                    reasons[reason] = reasons.get(reason, 0) + 1
            if reasons:
                print(f"     未执行原因: {reasons}")
    if total_recoverable:
        print(f"\n  💡 {total_recoverable} 例可恢复——请连接缺失设备后重跑（skip 用例自动重试）")
    print("=" * 60)
    return 1 if total_recoverable else 0


def main():
    ap = argparse.ArgumentParser(description="设备类型覆盖检查与提醒")
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--pre", action="store_true", help="执行前检查")
    mode.add_argument("--post", action="store_true", help="执行后检查")
    ap.add_argument("--run-dir", required=True)
    ap.add_argument("--sn", default=None, help="指定设备 SN（逗号分隔；缺省 hdc 自动）")
    args = ap.parse_args()
    sns = args.sn.split(",") if args.sn else None
    if args.pre:
        sys.exit(pre_check(args.run_dir, sns))
    sys.exit(post_check(args.run_dir, sns))


if __name__ == "__main__":
    main()
