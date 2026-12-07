# -*- coding: utf-8 -*-
"""parallel_exec.py —— 多设备并发执行器（v2.2.77）

按 device_gate 绑定的 device_sn 分组用例，每组一个子进程串行执行，
组间（设备间）并发。只采集证据；当前 Agent 随后加载 ux-judge Skill。

用法：
  python parallel_exec.py --run-dir <run目录>

设计：
  · 主进程读 cases/*/case.json 的 device_sn 分组
  · 每组 spawn `python exec_worker.py --case-list id1,id2 --device-sn sn`
  · 主进程 wait all + 汇总退出码
  · 不调用 UX 判定脚本，不启动子 Agent
"""
import argparse
import json
import os
import subprocess
import sys
from datetime import datetime

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

WORKER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "exec_worker.py")


def group_cases(run_dir):
    """按 device_sn 分组用例。"""
    import glob
    groups = {}
    for cj in sorted(glob.glob(os.path.join(run_dir, "cases", "*", "case.json"))):
        with open(cj, encoding="utf-8") as f:
            c = json.load(f)
        sn = c.get("device_sn")
        if not sn:
            continue
        # 跳过已有 result 且非 blocked 的
        rf = os.path.join(os.path.dirname(cj), "result.json")
        if os.path.isfile(rf):
            with open(rf, encoding="utf-8") as handle:
                r = json.load(handle)
            if r.get("execution_status") == "executed":
                continue
        groups.setdefault(sn, []).append(c["caseId"])
    return groups


def main():
    ap = argparse.ArgumentParser(description="多设备并发执行器")
    ap.add_argument("--run-dir", required=True)
    args = ap.parse_args()

    groups = group_cases(args.run_dir)
    if not groups:
        print("PARALLEL: 无待执行用例（全部已执行或无 device_sn 绑定）")
        return 0

    print("=" * 60)
    print(f"【并发执行计划】{datetime.now().strftime('%H:%M:%S')}")
    procs = []
    for sn, cids in groups.items():
        print(f"  设备 {sn}: {len(cids)} 例 → {cids[:5]}{'…' if len(cids)>5 else ''}")
        cmd = [sys.executable, WORKER,
               "--run-dir", args.run_dir,
               "--device-sn", sn,
               "--case-list", ",".join(cids)]
        log = open(os.path.join(args.run_dir, f"parallel_{sn.replace(':', '_')}.log"), "w")
        p = subprocess.Popen(cmd, stdout=log, stderr=subprocess.STDOUT)
        procs.append((sn, p, log))
    print(f"  共 {len(procs)} 设备并发执行中…")
    print("=" * 60)

    failed = []
    for sn, p, log in procs:
        rc = p.wait()
        log.close()
        status = "OK" if rc == 0 else f"FAIL(rc={rc})"
        print(f"  [{sn}] {status}")
        if rc != 0:
            failed.append(sn)

    # 汇总
    total = sum(len(v) for v in groups.values())
    ok = 0
    for sn, cids in groups.items():
        for cid in cids:
            rf = os.path.join(args.run_dir, "cases", cid, "execution-receipt.json")
            if os.path.isfile(rf):
                with open(rf, encoding="utf-8") as handle:
                    r = json.load(handle)
                if r.get("status") == "executed":
                    ok += 1
    print(f"\n【并发执行汇总】{ok}/{total} 例执行成功"
          + (f"，失败设备: {failed}" if failed else ""))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
