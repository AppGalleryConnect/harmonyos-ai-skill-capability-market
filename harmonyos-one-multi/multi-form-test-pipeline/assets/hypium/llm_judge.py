#!/usr/bin/env python3
"""OneMulti run-level report aggregation (03-ux-health-report.json). No UX execution.

v2.2.148：config 体系随 subagent 判定改造退役（判定模型 = 平台当前模型，
判定入口 = ux-judge 2.2.4 的 emit-jobs / subagent 答题 / ingest-answers 三步
编排，见其 SKILL.md）——本包装入口只保留零模型聚合刷新（--run-dir
--refresh-only）；判定不再经由本入口派发。
"""
import argparse
import json
import os
import sys

try:
    from .contract_status import backfill_case, load_run_state
except ImportError:
    from contract_status import backfill_case, load_run_state


def collect_run_report(run_dir: str, model: str = None) -> dict:
    """聚合 cases/ 下已有 result.json 的用例 → run 级报告（写 03-ux-health-report.json）。

    边执行边判定的报告层：每个用例判定完成即落盘 result.json，本函数随时可增量重建
    run 级汇总（已判定用例计入、未判定用例不在场），无需等全部用例执行完。

    v2.2.23 E4 口径：通过率分母只含实执行（executed）用例的判定项——门禁跳过
    （not_executed_gated）/环境受阻（env_mismatch）不进分母也不进分子。
    v2.2.34（用户裁决 2026-09-28）：形态不可达（env_block.kind=form_unreachable）
    重分类为 error 并计入分母——用例声明了形态、执行链交付不了就是执行错误，
    不再统计隐身；旧产物（execution_status=env_mismatch）按 kind 兼容重分类。
    报告头部强制列「生成 N / 门禁跳过 K / 环境受阻 B / 执行错误 E / 实执行 J」。
    旧产物兼容：无 execution_status 的 device_gate 结果（带 device_gate 键）视作
    gated、其余视作 executed。"""
    cases_root = os.path.join(run_dir, "cases")
    agg, pending = [], 0
    generated = 0
    if os.path.isdir(cases_root):
        names = sorted(os.listdir(cases_root))
        for name in names:  # 生成 N = case.json 计数（E4 头部口径）
            if os.path.isfile(os.path.join(cases_root, name, "case.json")):
                generated += 1
        for name in names:
            rf = os.path.join(cases_root, name, "result.json")
            if os.path.isfile(rf):
                try:
                    with open(rf, encoding="utf-8") as f:
                        s = json.load(f)
                except (json.JSONDecodeError, OSError):
                    continue
                if "total" in s:  # llm_judge summary 格式；执行格式（无 total）= 尚未判定
                    # v2.2.112 契约回填：执行/门禁写入点遗漏 contract 字段的机械兜底
                    # （幂等；仅 ADAPT——ux_result_import/device_gate 主路径之外的历史
                    # 与中断产物在此补齐，Workflow 任意时刻读 result.json 均有契约字段）
                    updated = backfill_case(os.path.join(cases_root, name))
                    if updated is not None:
                        s = updated
                    agg.append(s)
                else:
                    pending += 1

    def _status(s):
        if s.get("execution_status"):
            return s["execution_status"]
        return "not_executed_gated" if s.get("device_gate") else "executed"

    def _is_form_err(s):
        # v2.2.34：形态不可达 = 执行错误（新旧产物统一口径）
        # v2.2.47：rotation_locked_by_app（app 锁方向=真实发现）同口径计入——
        # 分型判据第一原则：真实发现不隐身；rotation_channel_dead/assist_timeout
        # 保持 blocked 不进分母（通道死禁止下不可达结论，待人工复核）
        return (s.get("env_block") or {}).get("kind") in (
            "form_unreachable", "rotation_locked_by_app")

    def _kind_counts(cases):
        # v2.2.47 分型计数（03 报告头部新增 form_error_kinds/blocked_kinds——
        # 03 侧透传；04 方向支持矩阵由 report_builder 从 captures 聚合）
        counts = {}
        for s in cases:
            k = (s.get("env_block") or {}).get("kind")
            if k:
                counts[k] = counts.get(k, 0) + 1
        return counts

    executed = [s for s in agg if _status(s) == "executed"]
    gated = [s for s in agg if _status(s) == "not_executed_gated"]
    env_blocked = [s for s in agg if _status(s) == "env_mismatch" and not _is_form_err(s)]
    errored = [s for s in agg if _status(s) == "error"
               or (_status(s) == "env_mismatch" and _is_form_err(s))]
    # v2.2.93：未登录受阻（fail·计入分母）单列计数——已计入 executed/failed，
    # 此处仅归因统计（报告头部与 04 渲染层透传）
    login_walled = [s for s in executed if s.get("login_wall")]
    # v2.2.98：已登录致检测目标消失（anonymous 启动探测·fail·计入分母）单列
    # 计数——与 login_walled 方向对称的归因统计（报告头部与 04 渲染层透传）
    login_preempted = [s for s in executed if s.get("login_state_preempted")]
    # 分母 = 实执行判定项 + 形态不可达错误项（v2.2.34：error 不再隐身）
    # v2.2.61：判定中断项（interrupted）剔出分母——infra 未完成既非缺陷也非通过，
    # 单列 interrupted_items 显式展示；judged = total - interrupted 为有效判定数
    # v2.2.63：页面不符项（page_mismatch）同口径剔出分母——执行侧导航缺陷不是
    # app 缺陷也不是通过，单列 page_mismatch_items（处置回执行侧修复循环）
    total = (sum(s.get("total", 0) for s in executed)
             + sum(s.get("total", 0) for s in errored))
    interrupted_items = sum(s.get("interrupted", 0) for s in executed)
    page_mismatch_items = sum(s.get("page_mismatch", 0) for s in executed)
    public_skipped = sum(s.get("skipped", 0) for s in executed
                         if s.get("schema_version") == "ux-judge.result/v1")
    judged = total - interrupted_items - page_mismatch_items - public_skipped
    passed = sum(s.get("passed", 0) for s in executed)
    report = {"run_dir": run_dir, "generated": generated, "cases": len(agg),
              "executed_cases": len(executed), "gated_cases": len(gated),
              "blocked_cases": len(env_blocked), "error_cases": len(errored),
              # v2.2.93 未登录受阻（fail·计入分母）归因计数（已含在 executed/failed）
              "login_wall_cases": len(login_walled),
              # v2.2.98 已登录致检测目标消失（anonymous 启动探测·fail·计入分母）
              # 归因计数（已含在 executed/failed；与 login_wall_cases 对称）
              "login_state_preempted_cases": len(login_preempted),
              # v2.2.47 分型明细（03 透传；04 方向支持矩阵数据源）
              "form_error_kinds": _kind_counts(errored),
              "blocked_kinds": _kind_counts(env_blocked),
              "pending_judgment": pending,
              "interrupted_items": interrupted_items,
              "page_mismatch_items": page_mismatch_items,
              "pass_rate": round(passed / judged * 100, 1) if judged else 0,
              "blocked_items": sum(s.get("blocked", 0) for s in agg),
              "audit_warnings": sum(s.get("audit_warnings", 0) for s in executed),
              "model": model,
              # 判定后复核为数据不足/采证无效时，真实模型用量仍已发生。
              "tokens_total": {k: sum((s.get("tokens") or {}).get(k, 0) for s in agg)
                               for k in ("prompt_tokens", "completion_tokens", "total_tokens")},
              "case_summaries": agg}
    if any(s.get("supplementary_health") for s in agg):
        if __package__:
            from .supplementary_health import partition, summary
        else:
            from supplementary_health import partition, summary
        adapt_rows, health_rows = [], []
        for case_result in executed:
            adapt, health = partition(case_result)
            adapt_rows.extend(adapt)
            health_rows.extend(health)
        report["adapt_summary"] = summary(adapt_rows)
        report["health_summary"] = summary(health_rows)
        denominator = report["adapt_summary"]["pass"] + report["adapt_summary"]["fail"]
        report["pass_rate"] = round(report["adapt_summary"]["pass"] / denominator * 100, 1) if denominator else 0
    # v2.2.112 契约：整轮状态镜像（权威源 run-state.json——new_run 初始化 running、
    # ux_result_import 逐例心跳、report_builder 收尾置 completed；Skill 崩溃无法自我
    # 标注，interrupted 由 Workflow 按 run_state_updated_at/超时推断）
    _run_state = load_run_state(run_dir)
    if _run_state:
        report["run_state"] = _run_state.get("run_state")
        report["run_state_started_at"] = _run_state.get("started_at")
        report["run_state_updated_at"] = _run_state.get("updated_at")
    if os.path.isfile(os.path.join(run_dir, "execution-plan.json")):
        try:
            if __package__:
                from .execution_audit import audit
            else:
                from execution_audit import audit
            completion = audit(run_dir)
        except (OSError, ValueError, TypeError, KeyError) as exc:
            completion = {"complete": False, "error": str(exc)}
        report["execution_audit"] = completion
        report["execution_complete"] = completion["complete"]
        report["pending_execution_cases"] = sum(
            r["status"] == "pending" for r in completion.get("cases", []))
    # 原子写（v2.2.26）：先写 .tmp 再 os.replace——后台流水线模式下执行/判定进程
    # 并发刷新 03 时防读到半截 JSON（os.replace 同盘原子替换，Windows/Linux 一致）
    out = os.path.join(run_dir, "03-ux-health-report.json")
    tmp = out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    os.replace(tmp, out)
    return report


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="OneMulti run-level report aggregation only (zero model)")
    ap.add_argument("--run-dir", help="run 根——聚合 cases/*/result.json 刷新 03 报告")
    ap.add_argument("--refresh-only", action="store_true",
                    help="聚合刷新 03-ux-health-report.json（唯一支持的模式）")
    args = ap.parse_args(argv)
    if args.refresh_only and args.run_dir:
        rep = collect_run_report(args.run_dir)
        print(json.dumps({k2: rep[k2] for k2 in (
            "generated", "cases", "executed_cases", "gated_cases", "blocked_cases",
            "error_cases", "pending_judgment", "pass_rate", "audit_warnings")},
            ensure_ascii=False))
        return 0
    ap.error("Judgment belongs to ux-judge Skill (emit-jobs → subagent → ingest-answers, "
             "per its SKILL.md); this tool only supports --run-dir --refresh-only.")


if __name__ == "__main__":
    sys.exit(main())
