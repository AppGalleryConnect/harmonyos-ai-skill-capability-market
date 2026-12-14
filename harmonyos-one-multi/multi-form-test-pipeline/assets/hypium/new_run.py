#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""run 目录初始化器（v2.2.90）：产物位置固定到被测工程 .onemulti/output/ 下。

背景（v2.2.89 及之前的落点漂移根因）：run 目录无代码级创建方，位置完全由
会话 cwd + agent 对 SKILL.md 文字约定的解释决定——约定写「skill 目录下
output/」，实际落「工程根 output/」。本脚本把创建动作代码化，路径唯一确定。

规格（用户裁决，v2.2.90）：
- run 根 = <工程根>/.onemulti/output/run-{YYYYMMDD-HHMMSS}/
- 工程根锚定（三级）：--project-root 显式指定 > 从当前目录向上找最近的含
  .onemulti 的祖先目录 > 当前目录（打警告——上下游产物 .onemulti/decisions.json
  本就来自上游一多 skill，工程里没有 .onemulti 时 stage1 输入也无处可取）
- 幂等建目录：.onemulti / .onemulti/output 不存在则逐级创建
- 撞名防撞：同秒重复调用 → run-{ts}-2、-3 … 递增序号
- v2.2.148：config 闸整体退役（判定模型 = 平台当前模型，subagent 模式，
  见 ux-judge 2.2.4）——new_run 零配置依赖，纯目录初始化
- stdout 协议：只输出 run 根绝对路径一行（供 agent 直接取用做后续
  --run-dir 传参）；人读日志一律走 stderr

用法：
  python assets/hypium/new_run.py                          # 锚定→建目录
  python assets/hypium/new_run.py --project-root <工程根>   # 工程根不在 cwd 祖先链
  python assets/hypium/new_run.py --print-only              # dry-run 只算路径不创建

回退：删除新建 run 目录即可（本脚本不改任何既有文件；run 根无 config
等外部依赖，回退无残留）。
"""
import argparse
import os
import sys
import time


def log(msg: str) -> None:
    print(f"[new_run] {msg}", file=sys.stderr)


def find_project_root(start: str):
    """从 start 向上找最近的含 .onemulti 的祖先目录；找到返回 (路径, 'found')，
    到根仍未找到返回 (None, 'none')。"""
    cur = os.path.abspath(start)
    while True:
        if os.path.isdir(os.path.join(cur, ".onemulti")):
            return cur, "found"
        parent = os.path.dirname(cur)
        if parent == cur:
            return None, "none"
        cur = parent



def create_run(project_root):
    """创建独立 run；回归与普通任务共用路径与防撞规则（v2.2.147：run 不落 config）。"""
    out_dir = os.path.join(os.path.abspath(project_root), ".onemulti", "output")
    os.makedirs(out_dir, exist_ok=True)
    ts = time.strftime("%Y%m%d-%H%M%S")
    n = 1
    while True:
        run_dir = os.path.join(out_dir, f"run-{ts}" + (f"-{n}" if n > 1 else ""))
        try:
            os.mkdir(run_dir)
            break
        except FileExistsError:
            n += 1
    return run_dir


def main() -> int:
    ap = argparse.ArgumentParser(
        description="run 目录初始化器（v2.2.90）：固定产物位置到工程 .onemulti/output/")
    ap.add_argument("--project-root", default=None,
                    help="被测工程根（缺省：从当前目录向上找最近 .onemulti 祖先；"
                         "找不到用当前目录并打警告）")
    ap.add_argument("--print-only", action="store_true",
                    help="dry-run：只打印将创建的 run 根路径，不建目录")
    args = ap.parse_args()

    # ---- 1) 工程根锚定 ----
    if args.project_root:
        proj = os.path.abspath(args.project_root)
        how = "explicit"
    else:
        proj, how = find_project_root(os.getcwd())
        if proj is None:
            proj = os.getcwd()
            how = "cwd"
    log(f"工程根锚定（{how}）: {proj}")
    if how == "cwd":
        log("WARN: 当前目录祖先链上未发现 .onemulti——按用户规格在当前目录创建。"
            "若这里不是被测工程根，请 --project-root 显式指定后重跑；另注："
            "stage1 输入 .onemulti/decisions.json 需上游一多 skill 提供。")

    # ---- 2) run 根路径（撞名递增序号）----
    out_dir = os.path.join(proj, ".onemulti", "output")
    ts = time.strftime("%Y%m%d-%H%M%S")
    run_dir = os.path.join(out_dir, f"run-{ts}")
    n = 2
    while os.path.exists(run_dir):
        run_dir = os.path.join(out_dir, f"run-{ts}-{n}")
        n += 1

    if args.print_only:
        print(run_dir)
        log(f"print-only：将创建 {run_dir}（未落盘）")
        return 0

    # ---- 3) 幂等建目录（.onemulti / .onemulti /output 逐级）----
    run_dir = create_run(proj)
    log(f"run 根已创建: {run_dir}")
    # ---- 3b) 说明（v2.2.148）：判定模型 = 平台当前模型（subagent 模式），
    #      本 skill 与 run 根均无 config 依赖——阶段 1 建目录即完成。

    # ---- 4b) run-state 初始化（v2.2.112 契约：整轮状态基准）----
    # running 起始；ux_result_import 逐例心跳推进 updated_at；report_builder 生成
    # 04 后置 completed。interrupted 由 Workflow 按 updated_at/超时推断（Skill 崩溃
    # 无法自我标注）。失败不阻断 run 创建（契约文件缺席 Workflow 有明确缺失信号）。
    try:
        if __package__:
            from .contract_status import init_run_state
        else:
            from contract_status import init_run_state
        init_run_state(run_dir)
        log(f"run-state 已初始化: {os.path.join(run_dir, 'run-state.json')}")
    except Exception as exc:
        log(f"WARN: run-state 初始化失败（{exc}）——流水线契约 run_state 将缺席")

    print(run_dir)
    return 0


if __name__ == "__main__":
    sys.exit(main())
