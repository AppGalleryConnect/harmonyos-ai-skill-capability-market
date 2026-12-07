# -*- coding: utf-8 -*-
"""exec_worker.py —— 单设备串行执行 worker（被 parallel_exec.py spawn，v2.2.77）

在自己的设备上逐用例采集证据；判定由当前 Agent 调用独立 Skill，输出写 parallel_{sn}.log。
"""
import argparse
import json
import os
import subprocess
import sys

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def run_case(run_dir, cid):
    d = os.path.join(run_dir, "cases", cid)
    script = os.path.join(d, "hypium_script.py")
    log = os.path.join(d, "exec.log")
    if not os.path.isfile(script):
        print(f"[{cid}] SKIP: 无脚本")
        return 0
    with open(log, "w") as f:
        rc = subprocess.call([sys.executable, script, d], stdout=f, stderr=subprocess.STDOUT)
    if rc != 0:
        # 读错误行
        with open(log, errors="ignore") as f:
            lines = [l for l in f if "Error" in l or "assert" in l.lower()]
        print(f"[{cid}] EXEC_FAIL rc={rc}: {lines[-1].strip() if lines else '?'}")
        return 1
    # 检查是否 CASE_DONE
    with open(log, errors="ignore") as f:
        content = f.read()
    if "CASE_SKIPPED" in content:
        print(f"[{cid}] SKIPPED")
        return 0
    if "CASE_DONE" not in content:
        print(f"[{cid}] EXEC_FAIL: no CASE_DONE")
        return 1
    print(f"[{cid}] EXEC_OK")
    print(f"[{cid}] UX_JUDGMENT_PENDING: current Agent must load ux-judge Skill")
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run-dir", required=True)
    ap.add_argument("--device-sn", required=True)
    ap.add_argument("--case-list", required=True)
    args = ap.parse_args()

    cids = args.case_list.split(",")
    print(f"Worker {args.device_sn}: {len(cids)} 例")
    ok = 0
    for cid in cids:
        rc = run_case(args.run_dir, cid)
        if rc == 0:
            ok += 1
    print(f"Worker {args.device_sn} 完成: {ok}/{len(cids)}")
    return 0 if ok == len(cids) else 1


if __name__ == "__main__":
    sys.exit(main())
