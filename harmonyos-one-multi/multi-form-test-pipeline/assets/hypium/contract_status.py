# -*- coding: utf-8 -*-
"""
contract_status.py —— 流水线契约四态推导器（v2.2.112）

职责：把 result.json 的既有字段**机械推导**为开发流水线契约的检查级四态
（passed / failed / not_verified / not_applicable）+ reason（通过为 null），
以及按 verifyState 形态分组的 state_results；维护整轮状态 run-state.json。
纯确定性推导——不调用模型、不改写 verdict、不推断形态（形态来自 case.json
转换期声明的 stateMap）。

契约口径（1_pipeline-contract-requests-analysis.md 定稿，D5）：
  - 门禁 skip（not_executed_gated）        → not_applicable（本环境不适用）
  - E4 error（form_unreachable / rotation_locked_by_app，v2.2.34 计入分母
    = 真实发现）                            → failed（与通过率分母一致）
  - env_mismatch（rotation_channel_dead 等
    不计分母）                              → not_verified（环境受阻）
  - 判定中断 / 页面不符 / 证据受阻 / 待判定 → not_verified
  - login_wall / login_state_preempted（v2.2.93/98 计 fail 进分母，
    hypium_lib 已写 fail 判定行）           → failed（reason 前缀归因注明）

run-state.json 生命周期：
  new_run.py 建 run 时 init（running）→ ux_result_import 逐例判定后 touch
  （updated_at 心跳，Workflow 据此判 interrupted）→ report_builder 生成 04 后
  complete（completed；Skill 崩溃无法自我标注，interrupted 由 Workflow 推断）。

运行时开销：微秒级纯函数，挂接在结果落盘/报告聚合的既有写入点——无新增
模型调用、无新增设备操作（定稿方案 §五承诺）。

用法：
  python assets/hypium/contract_status.py --run-dir <run>   # 为缺 contract 的 result.json 回填（幂等）
  python assets/hypium/contract_status.py --selftest        # 四态映射/分形态/run-state 断言
"""

import argparse
import datetime
import json
import os
import re
import sys

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

TOOL_VERSION = "1.0 (v2.2.112)"
RUN_STATE_NAME = "run-state.json"


def _now() -> str:
    return datetime.datetime.now().isoformat(timespec="seconds")


def write_json_atomic(path: str, payload: dict) -> None:
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


# ---------------------------------------------------------------- 契约四态 --
def _effective_exec(result: dict) -> dict:
    """执行信息载体：导入形态（exec_result 子对象）或直写形态（顶层）。"""
    exec_result = result.get("exec_result")
    if isinstance(exec_result, dict) and exec_result:
        return exec_result
    return result


def _e4_status(result: dict) -> str:
    """E4 执行口径分类（与 report_builder._case_status / llm_judge._status 同源）。"""
    exec_part = _effective_exec(result)
    st = exec_part.get("execution_status") or result.get("execution_status")
    if not st:
        if exec_part.get("device_gate") or result.get("device_gate"):
            return "not_executed_gated"
        return "executed"
    if (st == "env_mismatch"
            and (exec_part.get("env_block") or {}).get("kind") in (
                "form_unreachable", "rotation_locked_by_app")):
        return "error"  # v2.2.34：形态不可达=真实发现，计入分母
    return st


def _rows_contract(rows: list) -> dict:
    """判定行（checks 逐意图或检测项行）→ 四态。fail 优先；纯机械不改写 verdict。"""
    real_fail = [r for r in rows if r.get("verdict") == "fail" and not r.get("interrupted")]
    if real_fail:
        reason = str(real_fail[0].get("reason") or "").strip() or "存在失败判定"
        return {"status": "failed", "reason": reason}
    if any(r.get("interrupted") for r in rows):
        return {"status": "not_verified", "reason": "判定中断待重判（模型/工具调用失败，不计分母）"}
    if any(r.get("verdict") == "page_mismatch" for r in rows):
        return {"status": "not_verified", "reason": "页面不符（导航未达目标页，不计分母）"}
    if any(r.get("verdict") == "blocked" for r in rows):
        return {"status": "not_verified", "reason": "判定证据受阻，需补采或修复判定输入"}
    if any(r.get("verdict") == "pass" for r in rows):
        return {"status": "passed", "reason": None}
    if rows and all(r.get("verdict") == "skip" for r in rows):
        reason = str(rows[0].get("reason") or "").strip() or "检测项不适用（skip）"
        return {"status": "not_applicable", "reason": reason}
    return {"status": "not_verified", "reason": "尚无有效判定结果"}


def derive_contract(result: dict) -> dict:
    """result.json（一多格式）→ 契约四态 {"status", "reason"}（通过 reason=None）。"""
    if not isinstance(result, dict) or not result:
        return {"status": "not_verified", "reason": "无结果产物"}
    exec_part = _effective_exec(result)
    st = _e4_status(result)
    if st == "not_executed_gated":
        rows = [r for r in (result.get("results") or []) if isinstance(r, dict)]
        reason = str(rows[0].get("reason") or "").strip() if rows else ""
        if not reason:
            reason = "设备门禁未执行（设备类型/分配设备缺席，不进分母）"
        return {"status": "not_applicable", "reason": reason}
    if st == "error":
        reason = str((exec_part.get("env_block") or {}).get("reason") or "").strip()
        if not reason:
            reason = "形态不可达/执行错误（v2.2.34 口径计入分母=真实发现）"
        return {"status": "failed", "reason": reason}
    if st == "env_mismatch":
        reason = str((exec_part.get("env_block") or {}).get("reason") or "").strip()
        if not reason:
            reason = "环境受阻未完成验证（不计分母）"
        return {"status": "not_verified", "reason": reason}
    # executed（含未知历史格式按 executed 处理）→ 判定层
    exec_verdict = exec_part.get("exec_verdict") or result.get("exec_verdict")
    if exec_verdict in ("fail", "error"):
        return {"status": "not_verified",
                "reason": "执行断言未通过（代码断言，非UX模型判定结论）"}
    rows = [r for r in (result.get("results") or []) if isinstance(r, dict)]
    contract = _rows_contract(rows)
    # 判定级中断兜底（judgment_status 与行级标志不一致的历史产物）
    if (result.get("judgment_status") == "interrupted"
            and contract["status"] == "passed"):
        return {"status": "not_verified", "reason": "判定调用中断（judgment_status=interrupted）"}
    # 归因注记（v2.2.93/98：login_wall/login_state_preempted 计 fail 进分母——
    # hypium_lib 已写 fail 判定行，此处仅在 reason 前缀注明，不改判）
    if contract["status"] == "failed":
        if exec_part.get("login_wall") or result.get("login_wall"):
            contract["reason"] = ("未登录受阻（v2.2.93 计 fail 进分母，用户装后门确认自担）："
                                  + contract["reason"])
        elif exec_part.get("login_state_preempted") or result.get("login_state_preempted"):
            contract["reason"] = ("已登录致检测目标消失（v2.2.98 计 fail 进分母）："
                                  + contract["reason"])
    return contract


# ------------------------------------------------------- 分形态 state_results --
def _normalize_intent(text) -> str:
    """意图复述归一化：去编号前缀（"1." / "2、" / "3)"）与首尾空白。"""
    t = str(text or "").strip()
    return re.sub(r"^[\s\d]+[.、)．:：]\s*", "", t).strip()


def derive_state_results(result: dict, case: dict):
    """按 verifyState 形态分组出分形态四态（批次三④：机械 group-by，模型不参与）。

    join 键：case.json.stateMap（checkpoint 文本 → {orientation, breakpoint}，
    转换期声明）× result.results[].checks[].intent（ux-judge v2.2 审计链逐意图
    复述）。匹配链：精确 → 归一化（去编号前缀）→ 声明文本包含——全部为确定性
    字符串运算，不做语义推断。无 checks 粒度/全部未匹配 → 沿用用例级契约结论
    并注明（不虚构分形态判定）。无 stateMap → None（不输出该键）。
    """
    if not isinstance(case, dict):
        return None
    state_map = case.get("stateMap")
    if not isinstance(state_map, dict) or not state_map:
        return None
    form = str(case.get("form") or "")
    cp_to_key = {}
    for cp_text, st in state_map.items():
        if not isinstance(st, dict):
            continue
        orient = str(st.get("orientation") or "").strip()
        if orient:
            key = f"{form}-{orient}"
        else:
            key = str(st.get("form") or f"{form}-{st.get('breakpoint') or '?'}")
        cp_to_key[str(cp_text)] = key
    if not cp_to_key:
        return None
    rows = []
    for item in result.get("results") or []:
        if not isinstance(item, dict):
            continue
        checks = item.get("checks")
        if isinstance(checks, list) and any(isinstance(c, dict) for c in checks):
            for c in checks:
                if isinstance(c, dict):
                    rows.append({"intent": str(c.get("intent") or ""),
                                 "verdict": c.get("verdict"),
                                 "reason": str(c.get("evidence") or c.get("reason") or "")})
        else:
            rows.append({"intent": "", "verdict": item.get("verdict"),
                         "reason": str(item.get("reason") or "")})
    groups, matched = {}, 0
    for r in rows:
        key = cp_to_key.get(r["intent"])
        if key is None and r["intent"]:
            norm = _normalize_intent(r["intent"])
            for cp_text, k in cp_to_key.items():
                if norm and (norm == _normalize_intent(cp_text) or cp_text in r["intent"]):
                    key = k
                    break
        if key is not None:
            groups.setdefault(key, []).append(r)
            matched += 1
    keys = sorted(set(cp_to_key.values()))
    out = {}
    if rows and not matched:
        # 无逐意图粒度或全部未匹配 → 沿用用例级结论（注明），不虚构分形态判定
        case_level = derive_contract(result)
        for key in keys:
            out[key] = {"status": case_level["status"], "reason": case_level["reason"],
                        "note": "判定无逐意图 checks 或未匹配 stateMap——沿用用例级结论",
                        "items": []}
        return out
    for key in keys:
        grp = groups.get(key) or []
        if not grp:
            out[key] = {"status": "not_verified",
                        "reason": "该形态无对应判定意图（checks 未覆盖此形态的 checkpoint）",
                        "items": []}
            continue
        c = _rows_contract(grp)
        c["items"] = [r["intent"] or "?" for r in grp]
        out[key] = c
    if rows and matched < len(rows):
        out["_unmatched"] = {"count": len(rows) - matched,
                             "note": "未匹配 stateMap 的判定行数（不含入组，用例级 contract 兜底）"}
    return out


# ---------------------------------------------------------------- run 状态 --
def load_run_state(run_dir: str):
    path = os.path.join(run_dir or "", RUN_STATE_NAME)
    if not os.path.isfile(path):
        return None
    try:
        with open(path, encoding="utf-8-sig") as f:
            state = json.load(f)
        return state if isinstance(state, dict) else None
    except (json.JSONDecodeError, OSError):
        return None


def init_run_state(run_dir: str) -> str:
    """new_run 建 run 时初始化 running（已存在不覆盖——幂等）。"""
    path = os.path.join(run_dir, RUN_STATE_NAME)
    if not os.path.isfile(path):
        write_json_atomic(path, {"schema_version": 1, "run_state": "running",
                                 "started_at": _now(), "updated_at": _now()})
    return path


def touch_run_state(run_dir: str):
    """逐例判定后的心跳：只推进 updated_at；已完成不回退；无文件（旧 run）静默跳过。"""
    state = load_run_state(run_dir)
    if state is None or state.get("run_state") == "completed":
        return None
    state["updated_at"] = _now()
    write_json_atomic(os.path.join(run_dir, RUN_STATE_NAME), state)
    return state


def complete_run_state(run_dir: str) -> dict:
    """收尾链终点（report_builder 生成 04 后）置 completed。"""
    state = load_run_state(run_dir)
    if state is None:
        state = {"schema_version": 1, "started_at": _now()}
    if state.get("run_state") == "completed":
        return state
    state["run_state"] = "completed"
    state["completed_at"] = _now()
    state["updated_at"] = _now()
    write_json_atomic(os.path.join(run_dir, RUN_STATE_NAME), state)
    return state


# ---------------------------------------------------------------- 回填 --
def backfill_case(case_dir: str):
    """为缺 contract 的 result.json 回填四态（+state_results）。幂等；返回更新后 dict 或 None。

    仅 ADAPT 用例（开发契约「UX Health 仅在报告展示」——UX-HEALTH-/HEALTH- 两代命名都不输出契约字段）。
    """
    rf = os.path.join(case_dir, "result.json")
    if not os.path.isfile(rf):
        return None
    case = None
    cf = os.path.join(case_dir, "case.json")
    if os.path.isfile(cf):
        try:
            with open(cf, encoding="utf-8-sig") as f:
                case = json.load(f)
        except (json.JSONDecodeError, OSError):
            case = None
    if isinstance(case, dict) and str(case.get("caseId") or case.get("id") or "").startswith(("UX-HEALTH-", "HEALTH-")):
        return None
    try:
        with open(rf, encoding="utf-8-sig") as f:
            s = json.load(f)
    except (json.JSONDecodeError, OSError):
        return None
    if not isinstance(s, dict) or "total" not in s or "contract" in s:
        return None
    s["contract"] = derive_contract(s)
    sr = derive_state_results(s, case)
    if sr is not None:
        s["contract"]["state_results"] = sr
    write_json_atomic(rf, s)
    return s


def backfill_run(run_dir: str) -> int:
    cases_root = os.path.join(run_dir, "cases")
    if not os.path.isdir(cases_root):
        return 0
    n = 0
    for name in sorted(os.listdir(cases_root)):
        d = os.path.join(cases_root, name)
        if os.path.isdir(d) and backfill_case(d) is not None:
            n += 1
    return n


# ---------------------------------------------------------------- selftest --
def run_selftest() -> int:
    fails = 0
    groups = []

    def check(desc, ok):
        nonlocal fails
        groups.append((desc, ok))
        if not ok:
            fails += 1

    def _res(**kw):
        base = {"results": [], "total": 0, "passed": 0, "failed": 0, "skipped": 0}
        base.update(kw)
        return base

    # ① 执行层四态映射
    check("① 门禁 skip → not_applicable",
          derive_contract(_res(execution_status="not_executed_gated",
                               results=[{"item_id": "__device_gate__", "verdict": "skip",
                                         "reason": "分配设备不在线：requires.sn=SN-X"}]))
          == {"status": "not_applicable", "reason": "分配设备不在线：requires.sn=SN-X"})
    check("① E4 error（形态不可达）→ failed（D5：与分母口径一致）",
          derive_contract(_res(execution_status="env_mismatch",
                               env_block={"kind": "form_unreachable",
                                          "reason": "折叠态不可达"}))
          == {"status": "failed", "reason": "折叠态不可达"})
    check("① env_mismatch（通道死）→ not_verified",
          derive_contract(_res(execution_status="env_mismatch",
                               env_block={"kind": "rotation_channel_dead",
                                          "reason": "旋转通道无回执"}))
          == {"status": "not_verified", "reason": "旋转通道无回执"})
    check("① 导入形态（exec_result 载体）同口径",
          derive_contract(_res(exec_result={"execution_status": "error",
                                            "env_block": {"kind": "form_unreachable",
                                                          "reason": "md 不可达"}}))
          == {"status": "failed", "reason": "md 不可达"})
    check("① 执行断言未通过 → not_verified（非 UX 判定结论）",
          derive_contract(_res(execution_status="executed", exec_verdict="fail"))
          ["status"] == "not_verified")

    # ② 判定层四态映射
    check("② 全 pass → passed 且 reason=None",
          derive_contract(_res(execution_status="executed",
                               results=[{"item_id": "a", "verdict": "pass", "reason": "r"},
                                        {"item_id": "b", "verdict": "skip", "reason": "无输入框"}]))
          == {"status": "passed", "reason": None})
    check("② 存在 fail → failed（取首个失败原因）",
          derive_contract(_res(execution_status="executed",
                               results=[{"item_id": "a", "verdict": "pass", "reason": "r"},
                                        {"item_id": "b", "verdict": "fail", "reason": "列数未切换"}]))
          == {"status": "failed", "reason": "列数未切换"})
    check("② login_wall 归因前缀（v2.2.93 计 fail 进分母）",
          derive_contract(_res(execution_status="executed", login_wall=True,
                               results=[{"item_id": "a", "verdict": "fail", "reason": "登录墙阻挡"}]))
          == {"status": "failed",
              "reason": "未登录受阻（v2.2.93 计 fail 进分母，用户装后门确认自担）：登录墙阻挡"})
    check("② 判定中断 → not_verified",
          derive_contract(_res(execution_status="executed", judgment_status="interrupted",
                               results=[{"item_id": "a", "verdict": "fail", "reason": "r",
                                         "interrupted": True}]))["status"] == "not_verified")
    check("② 页面不符 → not_verified（不计分母）",
          derive_contract(_res(execution_status="executed",
                               results=[{"item_id": "a", "verdict": "page_mismatch", "reason": "r"}]))
          ["status"] == "not_verified")
    check("② 全 skip → not_applicable",
          derive_contract(_res(execution_status="executed",
                               results=[{"item_id": "a", "verdict": "skip", "reason": "无弹窗"}]))
          == {"status": "not_applicable", "reason": "无弹窗"})
    check("② 无判定行 → not_verified（待判定）",
          derive_contract(_res(execution_status="executed"))
          == {"status": "not_verified", "reason": "尚无有效判定结果"})

    # ③ 分形态 state_results（机械 join）
    case = {"caseId": "ADAPT-SIZE-001-FOLD", "form": "foldable",
            "stateMap": {"折叠态 sm 列表单列": {"orientation": "collapsed", "breakpoint": "sm"},
                         "展开 md 列表双列": {"orientation": "expanded", "breakpoint": "md"}}}
    judged = _res(execution_status="executed",
                  results=[{"item_id": "ADAPT-SIZE-001-FOLD-CP1", "verdict": "pass",
                            "reason": "ok", "checks": [
                                {"intent": "1. 折叠态 sm 列表单列", "verdict": "pass", "evidence": "e1"},
                                {"intent": "2. 展开 md 列表双列", "verdict": "fail",
                                 "evidence": "仍单列"}]}])
    sr = derive_state_results(judged, case)
    check("③ 分形态：折叠态 passed / 展开态 failed（编号前缀归一化 join）",
          sr is not None
          and sr.get("foldable-collapsed", {}).get("status") == "passed"
          and sr.get("foldable-expanded", {}).get("status") == "failed"
          and sr["foldable-expanded"]["reason"] == "仍单列")
    check("③ 无 stateMap → None（不输出该键）",
          derive_state_results(judged, {"caseId": "x"}) is None)
    no_checks = _res(execution_status="executed",
                     results=[{"item_id": "CP1", "verdict": "pass", "reason": "ok"}])
    sr2 = derive_state_results(no_checks, case)
    check("③ 无 checks 粒度 → 各形态沿用用例级结论并注明",
          sr2 is not None
          and all(v.get("status") == "passed" and "沿用用例级结论" in (v.get("note") or "")
                  for v in sr2.values()))

    # ④ run-state 生命周期
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        init_run_state(td)
        s1 = load_run_state(td)
        touch_run_state(td)
        s2 = load_run_state(td)
        complete_run_state(td)
        s3 = load_run_state(td)
        touch_run_state(td)  # 完成后心跳不回退
        s4 = load_run_state(td)
        check("④ run-state：init running → touch 推进 updated_at → complete 后不回退",
              s1.get("run_state") == "running" and s2.get("updated_at") >= s1.get("updated_at", "")
              and s3.get("run_state") == "completed" and s4.get("run_state") == "completed")
        # 回填幂等
        cdir = os.path.join(td, "cases", "C1")
        os.makedirs(cdir)
        with open(os.path.join(cdir, "result.json"), "w", encoding="utf-8") as f:
            json.dump(_res(execution_status="not_executed_gated",
                           results=[{"item_id": "g", "verdict": "skip", "reason": "设备缺席"}]), f)
        check("④ 回填：缺 contract 的 result.json 补齐且幂等",
              (backfill_case(cdir) or {}).get("contract", {}).get("status") == "not_applicable"
              and backfill_case(cdir) is None)
        check("④ 回填 CLI 计数", backfill_run(td) == 0)

    for desc, ok in groups:
        print("  [%s] %s" % ("PASS" if ok else "FAIL", desc))
    print("selftest：%d/%d 通过（契约四态/分形态/run-state/回填）" % (len(groups) - fails, len(groups)))
    return fails


def main():
    ap = argparse.ArgumentParser(description="流水线契约四态推导器（v2.2.112）")
    ap.add_argument("--run-dir", help="为 cases/*/result.json 回填缺失的 contract 字段（幂等）")
    ap.add_argument("--selftest", action="store_true", help="离线断言")
    args = ap.parse_args()
    if args.selftest:
        sys.exit(1 if run_selftest() else 0)
    if not args.run_dir:
        ap.error("需要 --run-dir 或 --selftest")
    n = backfill_run(args.run_dir)
    print("CONTRACT_BACKFILL %s：回填 %d 例（已含 contract 的跳过）" % (args.run_dir, n))
    sys.exit(0)


if __name__ == "__main__":
    main()
