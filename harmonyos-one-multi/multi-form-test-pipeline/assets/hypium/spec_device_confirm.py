# -*- coding: utf-8 -*-
"""
spec_device_confirm.py —— 阶段1→2 设备覆盖确认门（v2.2.92）

职责：01-test-spec.json 落盘后、阶段 2 用例生成前，把「本次 spec 涉及的设备类型」
与「当前连接设备」对照打印给用户确认——缺口显式留痕，用户裁决是否继续。

背景：v5.3 起 ADAPT/UX-HEALTH 按 targetForms 声明生成用例（不依赖在线设备），
无在线设备的类型在阶段 3 device_gate 全量 skip 不进分母——skip 语义正确，但
「整类设备缺席」信息要到阶段 3 闸门才暴露。本脚本把对齐动作前移到 spec 落盘
后立即完成：涉及哪些设备类型、在线哪些、缺哪些，控制台确认后落 receipt
（spec-device-confirm.json）。阶段 2 前置硬门禁：--check 校验 receipt 存在且
spec 指纹一致，缺失/过期（spec 变更后未重新确认）rc=1 阻断用例生成。

设备口径与 device_gate 完全同源：直接复用 probe_devices()（分类优先级
SN注册表→姿态→平板词→三折词→折叠家族词→vp 宽→兜底→unknown 不猜测）；
foldable 家族语义对齐闸门——仅 wide+standard 参与 fold 用例家族扇出，
仅 small/unresolved 在场时 fold 用例将全量 skip（PARTIAL 状态）。

spec 设备类型提取口径：逐点遍历 testPoints[] 的 verificationPlan[].form ∪
targetForms 求并集（ADAPT 点主源是 verificationPlan，UX-HEALTH 点主源是
targetForms，并集双兼容）；与 summary.deviceTypeCoverage 交叉校验，不一致打
WARN（以逐点遍历为准，防 summary 生成漂移）。

用法：
  python assets/hypium/spec_device_confirm.py --spec <run>/01-test-spec.json            # 预览矩阵
  python assets/hypium/spec_device_confirm.py --spec <run>/01-test-spec.json --confirm  # 用户确认后落 receipt
  python assets/hypium/spec_device_confirm.py --spec <run>/01-test-spec.json --check    # 阶段2 硬门禁校验
  python assets/hypium/spec_device_confirm.py --selftest                               # 离线断言

交互形态（预览+确认两段）：tty 直跑预览模式会追加 input() y/N 交互；agent
非交互终端两段走——先跑预览把矩阵给用户看，用户确认后 --confirm 落 receipt。
缺口（MISS/PARTIAL）允许继续（用户裁决）：缺口记入 receipt，对应类型阶段 3
自然 skip 不进分母，对齐 v5.3 按声明生成的哲学。
"""

import argparse
import datetime
import hashlib
import json
import os
import re
import sys
import tempfile

try:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

RECEIPT_NAME = "spec-device-confirm.json"
TOOL_VERSION = "2.2.92"
KNOWN_FORMS = ("phone", "foldable", "trifold", "tablet")
FOLD_FANOUT_FAMILIES = ("wide", "standard")  # device_gate 家族扇出参与集


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _form_sort_key(form):
    # 已知类型按 KNOWN_FORMS 顺序在前，未知类型按字典序殿后
    try:
        return (0, KNOWN_FORMS.index(form))
    except ValueError:
        return (1, form)


def parse_spec_devices(spec):
    """逐点提取设备类型全集 → (involved, warnings)。

    involved: {form: [tp_id...]}（同类型去重、保出现顺序）；
    warnings: summary.deviceTypeCoverage 交叉校验差异行（空 = 一致）。
    """
    points = spec.get("testPoints") or []
    involved = {}
    per_point = {}
    for tp in points:
        tp_id = tp.get("pointId") or tp.get("id") or "<无id>"
        forms = []
        for item in tp.get("verificationPlan") or []:
            f = (item or {}).get("form")
            if f and f not in forms:
                forms.append(f)
        for f in tp.get("targetForms") or []:
            if f and f not in forms:
                forms.append(f)
        per_point[tp_id] = forms
        for f in forms:
            involved.setdefault(f, [])
            if tp_id not in involved[f]:
                involved[f].append(tp_id)

    warnings = []
    summary_cov = ((spec.get("summary") or {}).get("deviceTypeCoverage"))
    if summary_cov is None:
        warnings.append("summary 无 deviceTypeCoverage（旧版 spec 结构）——跳过交叉校验，以逐点遍历为准")
    else:
        for tp_id, forms in per_point.items():
            declared = sorted(set(summary_cov.get(tp_id) or []))
            computed = sorted(set(forms))
            if declared != computed:
                warnings.append(
                    "summary.deviceTypeCoverage 与逐点遍历不一致: %s summary=%s 逐点=%s（以逐点为准）"
                    % (tp_id, declared or "缺失", computed or "空"))
        for tp_id in summary_cov:
            if tp_id not in per_point:
                warnings.append(
                    "summary.deviceTypeCoverage 含未知测试点 id: %s（spec 无此点）" % tp_id)

    involved = {f: involved[f] for f in sorted(involved, key=_form_sort_key)}
    return involved, warnings


def coverage_matrix(involved, devices):
    """涉及类型 × 在线设备对照 → rows（status: OK / PARTIAL / MISS）。"""
    rows = []
    for form, tp_ids in involved.items():
        matched = [d for d in devices if d.get("class") == form]
        note = ""
        if not matched:
            status = "MISS"
            note = "%d 个测试点将全量 skip（不进分母）" % len(tp_ids)
        elif form == "foldable":
            fanout = [d for d in matched
                      if (d.get("fold_family") or "") in FOLD_FANOUT_FAMILIES]
            if fanout:
                status = "OK"
                small = [d for d in matched if d not in fanout]
                if small:
                    note = "另有 small/unresolved 家族在场，不参与 fold 扇出"
            else:
                status = "PARTIAL"
                note = ("仅 small/unresolved 家族在场（%s）——fold 用例将全量 "
                        "skip（家族扇出不参与）" %
                        ", ".join(d.get("sn", "?") for d in matched))
        else:
            status = "OK"
        rows.append({"form": form, "points": len(tp_ids), "tp_ids": tp_ids,
                     "status": status, "matched": [d.get("sn", "?") for d in matched],
                     "note": note})
    return rows


def print_report(spec_path, spec_sha, involved, devices, rows, warnings, receipt):
    print("== SPEC-DEVICE-CONFIRM (v%s) ==" % TOOL_VERSION)
    print("spec: %s (sha256:%s)" % (os.path.basename(spec_path), spec_sha[:8]))
    if not involved:
        print("[WARN] spec 未提取到任何设备类型（testPoints 为空或 form/targetForms 缺失）")
    else:
        print("本次 spec 涉及设备类型: %s" % "  ".join(
            "%s(%d点)" % (r["form"], r["points"]) for r in rows))
    print("在线设备 (%d 台):" % len(devices))
    for d in devices:
        fam = d.get("fold_family")
        label = "%s  %s  %s%s" % (
            d.get("sn", "?"),
            d.get("name") or d.get("model") or "?",
            d.get("class") or "unknown",
            "/" + fam if fam else "")
        covered = [r["form"] for r in rows
                   if d.get("sn") in r["matched"]]
        print("  %s%s" % (label, ("  ← 覆盖 " + ", ".join(covered)) if covered else ""))
    unknown_devs = [d for d in devices if not d.get("class") or d["class"] == "unknown"]
    if unknown_devs:
        print("  [WARN] 分类 unknown 设备 %d 台（不猜测不绑定，不参与覆盖判定）: %s" % (
            len(unknown_devs), ", ".join(d.get("sn", "?") for d in unknown_devs)))
    print("覆盖矩阵:")
    for r in rows:
        line = "  %-9s %-7s %s" % (r["form"], r["status"], r["note"]) if r["note"] \
            else "  %-9s %-7s" % (r["form"], r["status"])
        print(line)
    for w in warnings:
        print("  [WARN] " + w)
    print("receipt: %s" % receipt)
    print("=" * 46)


def write_receipt(path, spec_path, spec_sha, involved, devices, rows, confirmed_by):
    gaps = [{"form": r["form"], "status": r["status"], "points": r["points"],
             "note": r["note"]} for r in rows if r["status"] != "OK"]
    receipt = {
        "tool": "spec_device_confirm.py",
        "version": TOOL_VERSION,
        "ts": datetime.datetime.now().isoformat(timespec="seconds"),
        "spec": os.path.basename(spec_path),
        "spec_sha256": spec_sha,
        "confirmed_by": confirmed_by,
        "involved": involved,
        "online_devices": [
            {"sn": d.get("sn"), "name": d.get("name"), "model": d.get("model"),
             "class": d.get("class"), "fold_family": d.get("fold_family")}
            for d in devices],
        "gaps": gaps,
    }
    with open(path, "w", encoding="utf-8") as f:
        json.dump(receipt, f, ensure_ascii=False, indent=2)
    return receipt


def check_receipt(path, spec_path, spec_sha):
    """阶段2 前置硬门禁：receipt 存在且 spec 指纹一致 → (ok, reason)。"""
    if not os.path.isfile(path):
        return False, "missing"
    try:
        with open(path, encoding="utf-8") as f:
            receipt = json.load(f)
    except (OSError, ValueError) as exc:
        return False, "corrupt(%s)" % exc
    saved = receipt.get("spec_sha256")
    if not saved or saved != spec_sha:
        return False, "stale(spec 已变更，需重新确认)"
    if receipt.get("spec") != os.path.basename(spec_path):
        return False, "stale(receipt 属于其他 spec)"
    return True, receipt.get("ts", "?")


def _fake_device(sn, cls, fam=None):
    return {"sn": sn, "class": cls, "fold_family": fam,
            "name": "Fake-" + sn, "model": "FAKE"}


def run_selftest():
    """纯离线断言（不碰 hdc）：解析/交叉校验/覆盖矩阵/receipt 回路。"""
    spec = {
        "testPoints": [
            {"id": "TP-1", "targetForms": ["phone", "foldable"],
             "verificationPlan": [
                 {"form": "phone"}, {"form": "foldable"}, {"form": "tablet"}]},
            {"pointId": "TP-2", "targetForms": ["foldable"]},  # 真实 spec 键名回灌
            {"id": "TP-UX", "targetForms": ["phone", "tablet", "trifold"]},
        ],
        "summary": {"deviceTypeCoverage": {
            "TP-1": ["phone", "foldable", "tablet"],
            "TP-2": ["foldable"],
            "TP-UX": ["phone", "tablet", "trifold"]}},
    }
    involved, warnings = parse_spec_devices(spec)
    assert set(involved) == {"phone", "foldable", "tablet", "trifold"}, involved
    assert involved["phone"] == ["TP-1", "TP-UX"]
    assert involved["trifold"] == ["TP-UX"]
    assert not warnings, warnings

    spec_bad = json.loads(json.dumps(spec))
    spec_bad["summary"]["deviceTypeCoverage"]["TP-2"] = ["phone"]
    spec_bad["summary"]["deviceTypeCoverage"]["TP-GHOST"] = ["phone"]
    _, warns2 = parse_spec_devices(spec_bad)
    assert len(warns2) == 2, warns2  # 不一致 + 未知点

    spec_old = {"testPoints": [{"pointId": "TP-X", "targetForms": ["phone"]}],
                "summary": {"adaptPoints": 1}}  # 旧版无 deviceTypeCoverage
    inv3, warns3 = parse_spec_devices(spec_old)
    assert set(inv3) == {"phone"} and len(warns3) == 1 and "旧版" in warns3[0]

    devs = [_fake_device("SN-P", "phone"),
            _fake_device("SN-F-S", "foldable", "small"),
            _fake_device("SN-T", "tablet")]
    rows = coverage_matrix(involved, devs)
    by_form = {r["form"]: r for r in rows}
    assert by_form["phone"]["status"] == "OK"
    assert by_form["tablet"]["status"] == "OK"
    assert by_form["foldable"]["status"] == "PARTIAL", by_form["foldable"]
    assert "全量 skip" in by_form["foldable"]["note"]
    assert by_form["trifold"]["status"] == "MISS"
    assert by_form["trifold"]["note"].startswith("1 个测试点")

    rows2 = coverage_matrix(involved, [_fake_device("SN-F", "foldable", "standard")])
    assert {r["form"]: r for r in rows2}["foldable"]["status"] == "OK"

    rows3 = coverage_matrix({"phone": ["TP-1"]}, [])
    assert rows3[0]["status"] == "MISS"

    with tempfile.TemporaryDirectory() as td:
        spec_file = os.path.join(td, "01-test-spec.json")
        with open(spec_file, "w", encoding="utf-8") as f:
            json.dump(spec, f)
        sha = sha256_file(spec_file)
        rcpt = os.path.join(td, RECEIPT_NAME)
        write_receipt(rcpt, spec_file, sha, involved, devs, rows, "selftest")
        ok, why = check_receipt(rcpt, spec_file, sha)
        assert ok and re.match(r"^\d{4}-", why), (ok, why)
        ok2, why2 = check_receipt(rcpt + ".none", spec_file, sha)
        assert not ok2 and why2 == "missing"
        with open(spec_file, "a", encoding="utf-8") as f:
            f.write(" ")
        ok3, why3 = check_receipt(rcpt, spec_file, sha256_file(spec_file))
        assert not ok3 and why3.startswith("stale"), (ok3, why3)
        with open(rcpt, "w", encoding="utf-8") as f:
            f.write("{broken")
        ok4, why4 = check_receipt(rcpt, spec_file, sha)
        assert not ok4 and why4.startswith("corrupt")

    print("SELFTEST_OK spec_device_confirm (%d 断言组)" % 7)
    return 0


def main():
    ap = argparse.ArgumentParser(description="spec 设备覆盖确认门（阶段1→2）")
    ap.add_argument("--spec", help="01-test-spec.json 路径")
    ap.add_argument("--workdir", help="receipt 目录（默认 spec 所在目录）")
    ap.add_argument("--confirm", "--yes", dest="confirm", action="store_true",
                    help="用户已确认，落 spec-device-confirm.json")
    ap.add_argument("--check", action="store_true",
                    help="阶段2 前置硬门禁：校验 receipt 存在且 spec 指纹一致")
    ap.add_argument("--selftest", action="store_true", help="离线断言")
    args = ap.parse_args()

    if args.selftest:
        sys.exit(run_selftest())
    if not args.spec:
        ap.error("--spec 必填（或 --selftest）")

    with open(args.spec, encoding="utf-8") as f:
        spec = json.load(f)
    spec_sha = sha256_file(args.spec)
    workdir = args.workdir or os.path.dirname(os.path.abspath(args.spec))
    receipt = os.path.join(workdir, RECEIPT_NAME)

    if args.check:
        ok, why = check_receipt(receipt, args.spec, spec_sha)
        if ok:
            print("SPEC_CONFIRM_OK receipt=%s 确认时间=%s" % (receipt, why))
            sys.exit(0)
        print("SPEC_CONFIRM_FAIL 原因=%s receipt=%s" % (why, receipt))
        print("先运行预览并把矩阵交用户确认，确认后 --confirm 落 receipt 再进阶段 2")
        sys.exit(1)

    involved, warnings = parse_spec_devices(spec)
    from device_gate import probe_devices
    devices = probe_devices()
    rows = coverage_matrix(involved, devices)
    print_report(args.spec, spec_sha, involved, devices, rows, warnings, receipt)

    if args.confirm:
        write_receipt(receipt, args.spec, spec_sha, involved, devices, rows,
                      confirmed_by="--confirm")
        print("RECEIPT_WRITTEN %s（缺口 %d 类已留痕，可进阶段 2）" % (
            receipt, sum(1 for r in rows if r["status"] != "OK")))
        sys.exit(0)

    if sys.stdin.isatty():
        try:
            answer = input("是否继续（缺口允许继续，将留痕）? [y/N] ").strip().lower()
        except (EOFError, OSError):
            answer = None  # 伪 tty（CI/管道）：视同非交互
        if answer in ("y", "yes"):
            write_receipt(receipt, args.spec, spec_sha, involved, devices, rows,
                          confirmed_by="tty-input")
            print("RECEIPT_WRITTEN %s" % receipt)
        else:
            print("未确认——receipt 未写入，阶段 2 硬门禁将阻断")
    else:
        print("非交互终端：确认后运行 --confirm 落 receipt（阶段 2 前置 --check 校验）")
        print("确认方式: python assets/hypium/spec_device_confirm.py --spec <spec> --confirm")
    sys.exit(0)


if __name__ == "__main__":
    main()
