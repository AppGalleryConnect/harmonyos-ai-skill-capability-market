# -*- coding: utf-8 -*-
"""
report_builder.py —— UX 健康检测可视化 HTML 报告生成器（multi-form-test-pipeline 阶段3 固定产物）

职责：汇总一个 run 目录的全部产物（用例定义 / hypium 执行日志 / 捕获记录 / LLM 判定结果 / token 用量），
生成自包含的单文件 HTML 报告（内联 CSS，截图走相对路径），落盘为 run 目录下 04-ux-report.html。

用法：
  python report_builder.py --run-dir <.onemulti/output/run-xxx> [--out 04-ux-report.html] [--title "自定义标题"]

数据源（缺任一不致命，对应区块显示占位说明）：
  cases/{case_id}/case.json        用例定义（页面/导航/场景/检测项）
  cases/{case_id}/run*.log         hypium 执行日志（轮次 + 每轮耗时，取日志时间戳首尾差）
  cases/{case_id}/captures.json    捕获点清单（截图 + 布局树 + 设备形态）
  cases/{case_id}/result.json      判定汇总（verdict/reason/issues/latency_ms/tokens）
  03-ux-health-report.json         run 级聚合（通过率 / token 总量 / 模型）
"""

import argparse
import glob
import html
import json
import os
import re
import sys
from datetime import datetime

# GBK 控制台自愈（v2.2.22 D2）：chcp 936 下 print 中文直接 UnicodeEncodeError 崩断执行链
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

LOG_TS = re.compile(r"\[(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})")

VERDICT_LABEL = {"pass": "通过", "fail": "问题", "skip": "跳过",
                 "blocked": "受阻（补采）", "error": "错误（形态·真实发现）",
                 "interrupted": "中断（调用失败·待重判）",
                 "page_mismatch": "页面不符（导航未达·不计分母）"}


def _case_status(result: dict) -> str:
    """E4（v2.2.23）执行口径分类：gated / env_mismatch / error / executed / pending。

    v2.2.34（用户裁决 2026-09-28）：形态不可达（env_block.kind=form_unreachable，
    含旧 env_mismatch 产物）重分类为 error——计入通过率分母；其余 env_mismatch
    仍不进分母。v2.2.47 分型扩展：rotation_locked_by_app（app 锁定方向=真实
    发现）同口径 error 计入分母；rotation_channel_dead/assist_timeout 保持
    env_mismatch 不进分母（待人工复核）。

    旧数据兼容：无 execution_status 但带 device_gate 键 → gated；无 result.json →
    pending；其余 → executed（含判定产物与纯执行产物）。"""
    if not result:
        return "pending"
    if result.get("execution_status"):
        st = result["execution_status"]
    else:
        st = "not_executed_gated" if result.get("device_gate") else "executed"
    if (st == "env_mismatch"
            and (result.get("env_block") or {}).get("kind") in (
                "form_unreachable", "rotation_locked_by_app")):
        return "error"
    return st


def e(s) -> str:
    return html.escape(str(s if s is not None else ""))


OUTCOME_LABELS = {
    "pass": "通过", "ux_fail": "UX判定未通过", "execution_failure": "执行失败或受阻",
    "judgment_failure": "UX判定未完成", "pending": "待执行或待判定", "skip": "跳过",
}


def case_outcome(case):
    """展示层归因，不修改原始verdict、计数或通过率分母。"""
    result = case.get("result") or {}
    receipt = case.get("execution") or {}
    status = _case_status(result)
    if status == "not_executed_gated":
        if result.get("skip_reason") == "test_data_insufficient":
            return "skip", str(result.get("reason") or "测试数据不足，无法验证")
        return "skip", "设备门禁未执行"
    if receipt.get("status") in ("failed", "blocked"):
        return "execution_failure", str(receipt.get("reason") or "脚本执行失败或设备受阻")
    if result.get("login_wall"):
        return "execution_failure", "登录前置条件不满足，未到达被测目标"
    if result.get("login_state_preempted"):
        return "execution_failure", "登录状态不符，被测目标不可达"
    if status in ("env_mismatch", "error", "failed", "blocked"):
        return "execution_failure", str((result.get("env_block") or {}).get("reason") or "执行或设备形态受阻，详见执行记录")
    if result.get("exec_verdict") in ("fail", "error"):
        return "execution_failure", "代码断言未通过；不是UX模型判定结论"
    rows = [row for row in result.get("results") or [] if isinstance(row, dict)]
    real_fail = any(row.get("verdict") == "fail" and not row.get("interrupted") for row in rows)
    if real_fail:
        return "ux_fail", "存在有效UX失败判定；具体证据见检测项明细"
    if result.get("page_mismatch") or any(row.get("verdict") == "page_mismatch" for row in rows):
        return "execution_failure", "页面不符，导航未到达目标页"
    if result.get("interrupted") or result.get("judgment_status") == "interrupted" or any(row.get("interrupted") for row in rows):
        return "judgment_failure", "模型调用或判定流程中断，不能视为应用缺陷"
    if result.get("blocked") or any(row.get("verdict") == "blocked" for row in rows):
        return "judgment_failure", "判定证据受阻，需要补充证据或修复判定输入"
    if result.get("passed", 0) > 0:
        return "pass", "已有通过判定"
    if result.get("skipped", 0) > 0:
        return "skip", "所有已返回检测项均不适用"
    return "pending", "脚本已执行，等待UX判定" if receipt.get("status") == "executed" else "尚无有效执行与判定结果"


def case_level_outcome(case) -> str:
    """v2.2.143 用例维度四桶归类（报告主口径，用户裁决 2026-10-27）。

    与 case_outcome 展示层归因的区别：环境受阻（env_mismatch，通道死等非真实
    发现）按 v2.2.23 精神归跳过剔出分母，而形态不可达（error，v2.2.34 真实发现）
    计问题侧——case_outcome 将两者并作 execution_failure，用例分账必须分家。
    其余归类复用 case_outcome（单一归因源，与「执行结果」分节展示一致）：
    pass→通过；ux_fail/execution_failure→问题（执行侧真实发现计问题侧）；
    skip→跳过；judgment_failure/pending→待判定（剔出分母，v2.2.61 精神沿用）。"""
    result = case.get("result") or {}
    if _case_status(result) == "env_mismatch":
        return "skip"
    kind = case_outcome(case)[0]
    if kind in ("ux_fail", "execution_failure"):
        return "fail"
    if kind == "skip":
        return "skip"
    if kind in ("judgment_failure", "pending"):
        return "pending"
    return "pass"


def case_level_counts(entries) -> dict:
    """用例维度四桶计数 + 用例通过率（v2.2.143 报告主口径）。

    通过率 = 通过用例 ÷（总用例 − 跳过 − 待判定）；entries 为含
    result/execution 两键的 case 列表（collect_case 产物或过滤视图）。"""
    buckets = {"pass": 0, "fail": 0, "skip": 0, "pending": 0}
    for case in entries:
        buckets[case_level_outcome(case)] += 1
    judged = len(entries) - buckets["skip"] - buckets["pending"]
    return {**buckets, "judged": judged,
            "pass_rate": round(buckets["pass"] / judged * 100, 1) if judged else 0}


def fmt_tokens(t: dict) -> str:
    if not t or not any(t.values()):
        return "—"
    return f"{t.get('total_tokens', 0):,}（输入 {t.get('prompt_tokens', 0):,} / 输出 {t.get('completion_tokens', 0):,}）"


def fmt_ms(ms) -> str:
    if ms is None:
        return "—"
    s = float(ms) / 1000
    return f"{s:.1f}s" if s < 90 else f"{int(s // 60)}m{int(s % 60):02d}s"


def parse_log_duration(log_path: str):
    """hypium 日志每行带 [YYYY-MM-DD HH:MM:SS] 时间戳，取首尾差为该轮执行耗时。"""
    try:
        with open(log_path, encoding="utf-8", errors="ignore") as f:
            text = f.read()
    except OSError:
        return None
    stamps = LOG_TS.findall(text)
    if len(stamps) < 2:
        return None
    try:
        t0 = datetime.strptime(stamps[0], "%Y-%m-%d %H:%M:%S")
        t1 = datetime.strptime(stamps[-1], "%Y-%m-%d %H:%M:%S")
    except ValueError:
        return None
    return max(0.0, (t1 - t0).total_seconds() * 1000)


def load_json(path: str):
    if os.path.isfile(path):
        try:
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, json.JSONDecodeError):
            pass
    return None


# --------------------------------------------------------------------------
def collect_case(case_dir: str) -> dict:
    """收集单个用例目录的全部报告数据。"""
    case = load_json(os.path.join(case_dir, "case.json")) or {}
    captures = load_json(os.path.join(case_dir, "captures.json")) or []
    for cap in captures:  # Windows 路径分隔符归一化（href/src 需正斜杠）
        for k in ("screenshot", "layout_tree"):
            if isinstance(cap.get(k), str):
                cap[k] = cap[k].replace(os.sep, "/")
    result = load_json(os.path.join(case_dir, "result.json"))
    # v2.2 双格式兼容：执行格式 result（{"id","result","asserts"}，FUNC 代码断言类，不调 LLM）
    # 无判定 summary 字段，直接进渲染会 KeyError——折算为等价 summary 形态：每条 assert
    # 转一个"检测项"行（verdict=pass/fail、reason 标注代码断言），error 用例整体 success=False。
    if result and "total" not in result:
        # v2.2.25 审计②：asserts 元素非 dict 防御（与 issues/checks 同缺陷类）
        asserts = [a for a in (result.get("asserts") or []) if isinstance(a, dict)]
        verdict = result.get("result")
        ok_n = sum(1 for a in asserts if a.get("ok"))
        result = {
            "total": len(asserts), "passed": ok_n,
            "failed": len(asserts) - ok_n, "skipped": 0,
            "success": verdict == "pass",
            "exec_verdict": verdict,
            "results": [{"item_id": "CODE-ASSERT",
                         "item_name": a.get("assert", ""),
                         "verdict": "pass" if a.get("ok") else "fail",
                         "reason": f"代码断言（不调 LLM）；执行判定 {verdict}",
                         "latency_ms": None, "tokens": None, "issues": []}
                        for a in asserts],
            "tokens": None,
        }

    rounds = sorted(glob.glob(os.path.join(case_dir, "run-round*.log")))
    final_log = os.path.join(case_dir, "run.log")
    durations = {os.path.basename(p): parse_log_duration(p) for p in rounds}
    if os.path.isfile(final_log):
        durations.setdefault("run.log", parse_log_duration(final_log))
    exec_ms = next((d for d in reversed([durations.get(k) for k in sorted(durations)]) if d), None)

    # v2.2.61：滑动证据信号聚合（hypium_lib swipe_verified 落盘 swipe_signals.log）。
    # all_fallback = 有滑动调用、锚点从未正命中（无 ANCHOR_OFFSCREEN/ANCHOR_MOVE）、
    # 且发生过 fallback——By 对象误注入/锚点文本过期等配置错误的指纹（此前只进
    # stdout，报告无从发现；单次 fallback 合法：窄屏顶出首屏属正常回退）
    swipe = {"calls": 0, "anchor_pos": 0, "fallback": 0, "all_fallback": False}
    sig_path = os.path.join(case_dir, "swipe_signals.log")
    if os.path.isfile(sig_path):
        try:
            with open(sig_path, encoding="utf-8", errors="ignore") as f:
                tags = [ln.strip() for ln in f if ln.strip()]
            terminals = {"SWIPE_VERIFIED_ANCHOR_OFFSCREEN", "SWIPE_VERIFIED_ANCHOR_MOVE",
                         "SWIPE_VERIFIED_SIG", "SWIPE_UNVERIFIED", "SWIPE_NAV_HIJACK"}
            anchor_pos_tags = {"SWIPE_VERIFIED_ANCHOR_OFFSCREEN", "SWIPE_VERIFIED_ANCHOR_MOVE"}
            calls = sum(1 for t in tags if t in terminals)
            anchor_pos = sum(1 for t in tags if t in anchor_pos_tags)
            fallback = sum(1 for t in tags if t == "SWIPE_ANCHOR_FALLBACK")
            swipe = {"calls": calls, "anchor_pos": anchor_pos, "fallback": fallback,
                     "all_fallback": calls > 0 and anchor_pos == 0 and fallback > 0}
        except OSError:
            pass

    return {
        "case_id": case.get("caseId") or os.path.basename(case_dir),
        "title": case.get("title", ""),
        # page 字段双形态：script_template 契约为路由字符串，旧版为 {name,route} dict——统一为 dict
        "page": case.get("page") if isinstance(case.get("page"), dict) else {
            "name": case.get("pageName") or case.get("page") or "—",
            "route": case.get("routeId", "")},
        # device 字段双形态（eval-v2 实测补充）：新契约为 sn 字符串，旧版为 {model,sn} dict——统一为 dict
        "device": case.get("device") if isinstance(case.get("device"), dict) else {
            "sn": case.get("device") or "—", "model": ""},
        "navigate": case.get("navigate", []),
        "scenarios": case.get("scenarios", []),
        "rounds": len(rounds) or (1 if os.path.isfile(final_log) else 0),
        "exec_ms": exec_ms,
        "round_durations": durations,
        "captures": captures,
        "result": result,
        "execution": load_json(os.path.join(case_dir, "execution-receipt.json")) or {},
        "swipe": swipe,
        # Windows 跨盘符 relpath 会 ValueError（案例盘 D: / cwd 盘 C:），报告固定落
        # run_dir、用例固定在 run_dir/cases/<id> —— 直接拼相对段，挂载点无关
        "rel_dir": ("cases/" + os.path.basename(case_dir.rstrip("/\\"))).replace(os.sep, "/"),
    }


CSS = """
:root{--pass:#16a34a;--fail:#dc2626;--skip:#6b7280;--line:#e5e7eb;--ink:#111827;--muted:#6b7280;--bg:#f6f7f9}
*{box-sizing:border-box}
body{margin:0;font:14px/1.6 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:var(--ink);background:var(--bg)}
.wrap{max-width:1180px;margin:0 auto;padding:28px 20px 60px}
header h1{font-size:22px;margin:0 0 4px}
header .sub{color:var(--muted);font-size:13px}
.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:20px 0}
.metric{background:#fff;border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.metric .k{font-size:12px;color:var(--muted)}
.metric .v{font-size:24px;font-weight:700;margin-top:2px}
.metric .v.pass{color:var(--pass)}.metric .v.fail{color:var(--fail)}
/* == v2.2.96 四部布局：侧栏 + 状态表 + 明细表 == */
.layout{display:flex;max-width:1440px;margin:0 auto;align-items:flex-start}
main.wrap{flex:1;min-width:0;max-width:none;margin:0;padding:26px 28px 60px}
aside.sidebar{width:232px;flex:none;position:sticky;top:0;max-height:100vh;overflow-y:auto;background:#fff;border-right:1px solid var(--line);padding:22px 18px}
.side-brand{font-weight:700;font-size:14px;line-height:1.5}
.side-brand small{display:block;color:var(--muted);font-weight:400;font-size:11px;margin-top:2px;word-break:break-all}
nav.side-nav{margin-top:16px;display:flex;flex-direction:column;gap:2px}
nav.side-nav>a{display:block;padding:7px 10px;border-radius:8px;color:var(--ink);text-decoration:none;font-size:13.5px;font-weight:600}
nav.side-nav>a:hover{background:#f3f4f6}
nav.side-nav>a.on{background:#fef2f2;color:var(--fail)}
nav.side-nav .sub{margin:2px 0 10px 14px;display:flex;flex-direction:column}
nav.side-nav .sub a{font-size:12.5px;color:var(--muted);text-decoration:none;padding:4px 10px;border-left:2px solid var(--line);line-height:1.4}
nav.side-nav .sub a:hover{color:var(--ink);border-left-color:var(--fail)}
.sec-title{font-size:19px;margin:22px 0 14px;padding-bottom:9px;border-bottom:2px solid var(--line);display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.sec-title .cnt{font-size:12.5px;color:var(--muted);font-weight:400}
table.stat-tbl td{vertical-align:top}
.pillwrap{display:flex;flex-wrap:wrap;gap:4px;align-content:flex-start}
a.pill{display:inline-block;padding:2px 9px;border-radius:999px;border:1px solid var(--line);background:#fff;font-size:11.5px;text-decoration:none;color:var(--ink);white-space:nowrap}
a.pill.p-pass{border-color:var(--pass);color:var(--pass)}
a.pill.p-fail{border-color:var(--fail);color:var(--fail);font-weight:600}
a.pill.p-gated{border-color:var(--skip);color:var(--skip)}
a.pill:hover{background:#f9fafb}
a.jump{color:inherit;text-decoration:none;border-bottom:2px dotted rgba(220,38,38,.5);padding-bottom:1px}
a.jump:hover{border-bottom-style:solid;opacity:.85}
section.failtbl tbody a.cid{color:var(--fail);font-weight:600;text-decoration:none}
section.failtbl tbody a.cid:hover{text-decoration:underline}
.fail-reason{font-size:12.5px;line-height:1.55}
.int-note{color:#b45309;font-size:12.5px}
section.failtbl tbody tr:nth-child(even) td{background:#fafafa}
@media (max-width:960px){.layout{display:block}aside.sidebar{position:static;width:auto;max-height:none;border-right:0;border-bottom:1px solid var(--line)}main.wrap{padding:18px 16px 40px}}
section.case{background:#fff;border:1px solid var(--line);border-radius:12px;padding:18px 20px;margin-bottom:18px}
.case-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:10px}
.case-head h2{font-size:17px;margin:0}
.badge{display:inline-block;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:600;color:#fff}
.b-pass{background:var(--pass)}.b-fail{background:var(--fail)}.b-skip{background:var(--skip)}.b-interrupted{background:#d97706}
.b-blocked{background:#7c3aed}.b-gated{background:var(--skip)}.b-error{background:#b45309}
.b-page_mismatch{background:#c2410c}
.integrity{background:#fff7ed;border:1px solid #c2410c;border-radius:10px;padding:12px 16px;margin:16px 0;font-size:13px;color:#7c2d12}
.integrity b{color:#c2410c}
.case-meta{color:var(--muted);font-size:13px;margin-top:6px;display:flex;flex-wrap:wrap;gap:16px}
details.blk{margin-top:12px;border:1px solid var(--line);border-radius:8px;padding:8px 12px;background:#fafafa}
details.blk summary{cursor:pointer;font-weight:600;font-size:13px}
table.items{width:100%;border-collapse:collapse;margin-top:10px;font-size:13px}
table.items th,table.items td{border-bottom:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top}
table.items th{color:var(--muted);font-weight:600;background:#fafafa}
.issue{border-left:3px solid var(--fail);background:#fef2f2;border-radius:4px;padding:6px 10px;margin:6px 0}
.issue .t{font-weight:600;color:var(--fail)}
.gallery{display:flex;flex-wrap:wrap;gap:10px;margin-top:10px}
.shot{width:150px}
.shot img{width:150px;border:1px solid var(--line);border-radius:6px;display:block}
.shot .cap{font-size:11px;color:var(--muted);margin-top:3px;word-break:break-all}
footer{color:var(--muted);font-size:12px;margin-top:26px;text-align:center}
.tok{color:var(--muted);font-size:12px;white-space:nowrap}
"""

JS = """
document.querySelectorAll('a.shot-link').forEach(a=>a.addEventListener('click',ev=>{ev.preventDefault();window.open(a.href,'_blank')}));
(function(){var links=[].slice.call(document.querySelectorAll('nav.side-nav>a'));
var map={};links.forEach(function(a){map[a.getAttribute('href').slice(1)]=a});
var ids=['sec-overview','sec-results','sec-issues','sec-cases'];
var secs=ids.map(function(i){return document.getElementById(i)}).filter(Boolean);
function upd(){var cur=secs[0];
for(var i=0;i<secs.length;i++){if(secs[i].getBoundingClientRect().top<=130)cur=secs[i]}
links.forEach(function(a){a.classList.remove('on')});
if(cur&&map[cur.id])map[cur.id].classList.add('on')}
window.addEventListener('scroll',upd,{passive:true});upd();})();
"""


def render_issue(iss: dict, rel_dir: str) -> str:
    shot = iss.get("screenshot") or ""
    # 判定 issues[].screenshot 为裸文件名（judgment 证据引用），归档实文件在 case/screenshots/
    # ——裸名补 screenshots/ 前缀；已含路径分隔符（向后兼容旧格式）原样拼接（run-20260923-155657 实证断链）
    if shot and "/" not in shot and "\\" not in shot:
        shot = "screenshots/" + shot
    link = f'<a class="shot-link" href="{e(rel_dir)}/{e(shot)}" target="_blank">{e(shot)}</a>' if shot else ""
    return (f'<div class="issue"><span class="t">[{e(iss.get("type", "问题"))}]</span> '
            f'<b>{e(iss.get("location", ""))}</b> — {e(iss.get("description", ""))} {link}</div>')


def render_case(c: dict, idx: int) -> str:
    r = c["result"]
    outcome, outcome_reason = case_outcome(c)
    st = {"pass": "pass", "ux_fail": "fail", "execution_failure": "error",
          "judgment_failure": "interrupted", "pending": "skip", "skip": "skip"}[outcome]
    st_txt = OUTCOME_LABELS[outcome]
    page = c["page"]
    meta = [
        f"页面：{e(page.get('name', '—'))}（{e(page.get('route', '—'))}）",
        f"设备：{e(c['device'].get('model') or c['device'].get('sn', '—'))}",
        f"执行轮次：{c['rounds']} 轮" + (f"（≤4 轮预算{'内' if c['rounds'] <= 4 else '超限'}）" if c["rounds"] else ""),
        f"执行耗时：{fmt_ms(c['exec_ms'])}",
        f"捕获点：{len(c['captures'])} 个",
    ]
    meta.append(f"归因：{e(outcome_reason)}")
    if r:
        meta.append(f"判定：通过 {r['passed']}/失败 {r['failed']}/跳过 {r['skipped']}"
                    + (f"/中断 {r['interrupted']}（待重判，不计分母）" if r.get("interrupted") else "")
                    + (f"/页面不符 {r['page_mismatch']}（导航未达，不计分母）"
                       if r.get("page_mismatch") else "")
                    + (f"/<b>已登录致检测目标消失（fail·计入分母·anonymous 启动探测）</b>"
                       if r.get("login_state_preempted") else "")
                    + (f"/<b>未登录受阻（fail·计入分母·用户装后门确认自担）</b>"
                       if r.get("login_wall") else ""))
        meta.append(f"判定 token：{fmt_tokens(r.get('tokens'))}")
        judge_ms = sum(x.get("latency_ms") or 0
                       for x in (r.get("results") or []) if isinstance(x, dict))
        meta.append(f"LLM 判定耗时：{fmt_ms(judge_ms)}")
    sw = c.get("swipe") or {}
    if sw.get("all_fallback"):
        meta.append(f"⚠ 滑动锚点全程未命中（{sw['calls']} 次调用均回退整树签名、正命中 0）"
                    "——guard/anchor 疑似配置错误（By 对象误注入/锚点文本过期），证据等级降级")

    rows = []
    # v2.2.25 审计②：results 为显式 null / 元素非 dict 防御——此前 x.get("issues", [])
    # 只防键缺失不防 null 值（for i in None → TypeError），单个畸形判定断掉整 run 报告
    if r:
        for x in (r.get("results") or []):
            if not isinstance(x, dict):
                continue
            v = x.get("verdict", "fail")
            # v2.2.61：调用失败占位（interrupted）独立徽章——不再混入 fail 伪装 app 缺陷
            if x.get("interrupted"):
                v = "interrupted"
            item_name = x.get("item_name", "")
            marker = r.get("supplementary_health") or {}
            if marker.get("schema") == "onemulti.supplementary-health/v1":
                category = ("Health" if marker.get("independent") else "附加 Health") if x.get("item_id") in marker.get("healthItemIds", []) else "Adapt"
                item_name = category + " · " + item_name
            # v2.2.34：旧产物形态不可达（blocked 项）→ error 展示（徽章+名称）
            # v2.2.47：rotation_locked_by_app（真实发现）同口径；分型文案与
            # skip_case 落盘一致
            bk = x.get("blocked_kind")
            if v == "blocked" and bk in ("form_unreachable", "rotation_locked_by_app"):
                v = "error"
                item_name = {
                    "form_unreachable": "执行错误（形态不可达·error·计入分母）",
                    "rotation_locked_by_app": "真实发现（应用锁定方向·error·计入分母）",
                }.get(bk, item_name)
            issues = "".join(render_issue(i, c["rel_dir"])
                             for i in (x.get("issues") or []) if isinstance(i, dict))
            rows.append(
                f"<tr><td style='white-space:nowrap'><span class='badge b-{v}'>{VERDICT_LABEL.get(v, v)}</span></td>"
                f"<td><b>{e(x.get('item_id'))}</b> {e(item_name)}"
                f"<div style='margin-top:3px'>{e(x.get('reason', ''))}</div>{issues}</td>"
                f"<td class='tok'>{fmt_ms(x.get('latency_ms'))}<br>{fmt_tokens(x.get('tokens'))}</td></tr>")
    else:
        rows.append("<tr><td colspan='3' style='color:var(--muted)'>尚未执行 LLM 判定（result.json 缺失）</td></tr>")

    gallery = "".join(
        f"<div class='shot'><a href='{e(c['rel_dir'])}/{e(x['screenshot'])}' target='_blank'>"
        f"<img src='{e(c['rel_dir'])}/{e(x['screenshot'])}' loading='lazy' alt='{e(x.get('name', ''))}'/></a>"
        f"<div class='cap'>{e(x.get('name', ''))}</div></div>"
        for x in c["captures"] if x.get("screenshot"))

    nav_txt = "".join(f"<li>{e(step)}</li>" for step in c["navigate"])
    scn_txt = "".join(f"<li>{e(s)}</li>" for s in c["scenarios"])
    rd_txt = "，".join(f"{k}: {fmt_ms(v)}" for k, v in sorted(c["round_durations"].items()) if v is not None) or "—"

    return f"""
<section class="case" id="case-{idx}">
  <div class="case-head"><h2>{e(c['case_id'])}</h2>
    <span class="badge b-{st}">{st_txt}</span>
    <span style="color:var(--muted);font-size:13px">{e(c['title'])}</span></div>
  <div class="case-meta">{''.join(f'<span>{m}</span>' for m in meta)}</div>
  <details class="blk"><summary>导航路径 / 场景 / 各轮耗时</summary>
    <div style="display:flex;gap:24px;flex-wrap:wrap;margin-top:6px">
      <div><b>导航</b><ol style="margin:4px 0 0 16px;padding:0">{nav_txt}</ol></div>
      <div><b>场景</b><ul style="margin:4px 0 0 16px;padding:0">{scn_txt}</ul></div>
      <div><b>各轮执行耗时</b><div style="margin-top:4px">{rd_txt}</div></div>
    </div></details>
  <table class="items"><thead><tr><th style="width:64px">判定</th><th>检测项与证据</th><th style="width:170px">耗时 / token</th></tr></thead>
  <tbody>{''.join(rows)}</tbody></table>
  {f"<details class='blk' open><summary>捕获截图（{len(c['captures'])}）</summary><div class='gallery'>{gallery}</div></details>" if gallery else ""}
</section>"""


def build_report(run_dir: str, title: str) -> str:
    cases_root = os.path.join(run_dir, "cases")
    case_dirs = sorted(d for d in glob.glob(os.path.join(cases_root, "*")) if os.path.isdir(d))
    cases = [collect_case(d) for d in case_dirs]

    top = load_json(os.path.join(run_dir, "03-ux-health-report.json")) or {}
    # E4（v2.2.23）口径：通过率分母只含实执行（executed）用例——门禁跳过/环境受阻
    # 不进分母；v2.2.34：形态不可达（error）计入分母；旧数据兼容分类见 _case_status
    executed_cases = [c for c in cases if _case_status(c["result"]) == "executed"]
    error_cases = [c for c in cases if _case_status(c["result"]) == "error"]
    gated_n = sum(1 for c in cases if _case_status(c["result"]) == "not_executed_gated")
    blocked_n = sum(1 for c in cases if _case_status(c["result"]) == "env_mismatch")
    error_n = len(error_cases)
    total = (sum(c["result"]["total"] for c in executed_cases if c["result"])
             + sum(c["result"]["total"] for c in error_cases if c["result"])) \
        or top.get("cases", 0)
    passed = sum(c["result"]["passed"] for c in executed_cases if c["result"])
    failed = sum(c["result"]["failed"] for c in executed_cases if c["result"])
    skipped = sum(c["result"]["skipped"] for c in executed_cases if c["result"])
    blocked_items = sum((c["result"] or {}).get("blocked", 0) for c in cases)
    # v2.2.61：判定中断（调用失败占位）剔出通过率分母——infra 未完成非缺陷；
    # 滑动锚点全程未命中用例数（swipe_signals.log 聚合，配置错误指纹）
    interrupted_items = sum((c["result"] or {}).get("interrupted", 0) for c in cases)
    # v2.2.63：页面不符（导航未达）剔出分母——执行侧导航缺陷非 app 缺陷也非通过
    page_mismatch_items = sum((c["result"] or {}).get("page_mismatch", 0) for c in cases)
    swipe_warn_cases = sum(1 for c in cases if (c.get("swipe") or {}).get("all_fallback"))
    # v2.2.93：未登录受阻（fail·计入分母）归因计数——用户装后门确认自担
    login_wall_n = sum(1 for c in cases
                       if (c["result"] or {}).get("login_wall"))
    # v2.2.98：已登录致检测目标消失（anonymous 启动探测·fail·计入分母）归因
    # 计数——与 login_wall_n 方向对称（该匿名没匿名），已含在 failed 里
    login_preempt_n = sum(1 for c in cases
                          if (c["result"] or {}).get("login_state_preempted"))
    public_skipped = sum((c["result"] or {}).get("skipped", 0) for c in executed_cases
                         if (c["result"] or {}).get("schema_version") == "ux-judge.result/v1")
    judged_total = total - interrupted_items - page_mismatch_items - public_skipped

    # v2.2.63 报告完整性断言：result.json 顶层计数 vs 逐项 verdict 重算——顶层是
    # llm_judge 聚合产物，局部重判/合并/中断任一环节漂移即两层失配（run-191002
    # 补判覆盖事故：顶层只剩 1 项、verdicts 却是另一套数）。失配 → 顶部 banner +
    # 控制台 INTEGRITY_WARN，不阻断渲染（verdicts 明细是唯一事实源）
    integrity_warnings = []
    for c in cases:
        r = c["result"]
        if not r or not isinstance(r.get("results"), list):
            continue
        rows_j = [x for x in r["results"] if isinstance(x, dict)]
        recompute = {
            "passed": sum(1 for x in rows_j if x.get("verdict") in
                          (("pass",) if r.get("schema_version") == "ux-judge.result/v1"
                           or r.get("skip_reason") == "test_data_insufficient" else ("pass", "skip"))),
            "failed": sum(1 for x in rows_j
                          if x.get("verdict") == "fail" and not x.get("interrupted")),
            "skipped": sum(1 for x in rows_j if x.get("verdict") == "skip"),
            "interrupted": sum(1 for x in rows_j if x.get("interrupted")),
            "page_mismatch": sum(1 for x in rows_j if x.get("verdict") == "page_mismatch"),
        }
        for name, recomputed in recompute.items():
            stored = r.get(name, 0) if name != "passed" else r.get("passed")
            if recomputed != stored:
                integrity_warnings.append(f"{c['case_id']}.{name}: 顶层={stored} 重算={recomputed}")
                print(f"INTEGRITY_WARN: {c['case_id']}.{name} 顶层={stored} "
                      f"重算={recomputed}（以 verdicts 明细为准）")

    # v2.2.143 用例维度主口径（用户裁决 2026-10-27）：通过/问题/跳过与通过率按用例
    # 分账，展示层本地计算为权威（与「执行结果」分节同一归类源，页面内数字自洽；
    # 03 顶层 pass_rate 为检测项口径，保留为对照行 item_pass_rate——两仓 llm_judge
    # 均不改）。补充健康模式（health_summary 在 03 顶层）沿用「通过率仅按 Adapt 项」
    # 裁决：用例按 Adapt 行归类（Health 附加行不计，复用 supplementary_health.partition）
    if "health_summary" in top:
        try:
            if __package__:
                from .supplementary_health import partition as _partition
            else:
                from supplementary_health import partition as _partition
        except ImportError:
            _partition = None
        clc_entries = []
        for c in cases:
            if not str(c["case_id"]).startswith("ADAPT-"):
                continue
            r = c["result"] or {}
            if r and _partition is not None:
                adapt_rows, _health_rows = _partition(r)
                if not adapt_rows:
                    continue  # 纯 Health 附加行用例，不入 Adapt 用例口径
                rows = [x for x in adapt_rows if isinstance(x, dict)]
                fr = dict(r)
                fr["results"] = adapt_rows
                fr["passed"] = sum(1 for x in rows if x.get("verdict") == "pass")
                fr["skipped"] = sum(1 for x in rows if x.get("verdict") == "skip")
                c = {"result": fr, "execution": c.get("execution") or {}}
            clc_entries.append(c)
    else:
        clc_entries = cases
    clc = case_level_counts(clc_entries)
    pass_rate = clc["pass_rate"]
    case_pass_n, case_fail_n = clc["pass"], clc["fail"]
    case_skip_n, case_pending_n = clc["skip"], clc["pending"]
    # 问题侧拆分：UX判定未通过（ux_fail）直接计数；执行失败或受阻 = 问题桶 − ux_fail
    # （环境受阻用例归跳过桶不计问题，case_outcome 的 execution_failure 不能直接用）
    case_uxfail_n = sum(1 for c in clc_entries if case_outcome(c)[0] == "ux_fail")
    case_execfail_n = case_fail_n - case_uxfail_n
    item_pass_rate = top.get("pass_rate",
                             round(passed / judged_total * 100, 1) if judged_total else 0)
    health_banner = ""
    if "health_summary" in top:
        adapt, health = top.get("adapt_summary", {}), top["health_summary"]
        health_banner = (f'<section class="card"><h2>Adapt 与附加 Health</h2>'
                        f'<p>Adapt：通过 {adapt.get("pass", 0)} / 未通过 {adapt.get("fail", 0)}；'
                        f'Health：通过 {health.get("pass", 0)} / 未通过 {health.get("fail", 0)} / 受阻 {health.get("blocked", 0)}。</p>'
                        '<p>通过率与用例三色按 Adapt 项/用例计算（Health 附加行不计入）；Health 不计原问题召回；Adapt 或 Health 任一项失败则 case 失败。下方原生检测项总计包含两类；未采集的检查不算通过。</p></section>')
    tokens_total = top.get("tokens_total") or {}
    judge_ms = sum(x.get("latency_ms") or 0
                   for c in executed_cases if c["result"]
                   for x in (c["result"].get("results") or []) if isinstance(x, dict))
    exec_ms_total = sum(c["exec_ms"] or 0 for c in cases)
    rounds_total = sum(c["rounds"] for c in cases)

    idx_map = {c["case_id"]: i for i, c in enumerate(cases)}
    adap = [c for c in cases if str(c["case_id"]).startswith("ADAPT-")]
    uxh = [c for c in cases if not str(c["case_id"]).startswith("ADAPT-")]

    # 问题用例明细表「关联issueID」列：02-test-cases.json 映射（缺失显示 — 不致命）
    tc2 = load_json(os.path.join(run_dir, "02-test-cases.json")) or {}
    issue_map = {}
    for _t in (tc2.get("adaptTestCases") or []) + (tc2.get("uxHealthTestCases") or []):
        if _t.get("issueId"):
            issue_map[_t.get("id")] = [str(_t["issueId"])]
        elif _t.get("issueIds"):
            issue_map[_t.get("id")] = [str(v) for v in _t["issueIds"]]

    failed_cases = [c for c in cases if case_outcome(c)[0] == "ux_fail"]
    adap_f = [c for c in failed_cases if str(c["case_id"]).startswith("ADAPT-")]
    uxh_f = [c for c in failed_cases if not str(c["case_id"]).startswith("ADAPT-")]

    def _fail_items(c):
        r = c["result"] or {}
        return [x for x in (r.get("results") or [])
                if isinstance(x, dict) and x.get("verdict") == "fail" and not x.get("interrupted")]

    def _fail_reason_cell(c):
        items = _fail_items(c)
        if not items:  # fail 徽章但 0 失败行 = 中断态（调用失败占位，不计分母）
            r = c["result"] or {}
            names = " / ".join(e(x.get("item_id") or "?") for x in (r.get("results") or [])
                               if isinstance(x, dict) and x.get("interrupted")) or "—"
            return f"<span class='int-note'>判定中断（调用失败·待重判，不计分母）：{names}</span>"
        parts = []
        for x in items:
            head = f"<b>{e(x.get('item_id'))}</b> {e(x.get('item_name', ''))}"
            issues = "".join(render_issue(i, c["rel_dir"])
                             for i in (x.get("issues") or []) if isinstance(i, dict))
            reason = (x.get("reason") or "").strip()
            if issues:  # 结构化证据块优先（含截图链接，与用例区段同源渲染）
                parts.append(head + issues)
            elif reason:
                clipped = re.sub(r"\s+", " ", reason)
                if len(clipped) > 200:
                    clipped = clipped[:200].rstrip() + "……（完整判定见用例区段）"
                parts.append(f"<div class='fail-reason' title='{e(reason)}'>{head}<br>{e(clipped)}</div>")
            else:
                parts.append(head)
        return "<br>".join(parts)

    def _fail_section(cid_list, sec_id, title, tbl_id_w):
        rows = []
        for c in cid_list:
            ids = issue_map.get(c["case_id"])
            rows.append(
                f"<tr><td style='white-space:nowrap'>"
                f"<a class='cid' href='#case-{idx_map[c['case_id']]}'>{e(c['case_id'])}</a></td>"
                f"<td>{e(c['title'] or '—')}</td>"
                f"<td class='fail-reason'>{_fail_reason_cell(c)}</td>"
                f"<td class='tok'>{e(', '.join(ids)) if ids else '—'}</td></tr>")
        if not rows:
            rows = ["<tr><td colspan='4' style='color:var(--muted)'>无问题用例</td></tr>"]
        n_int = sum(1 for c in cid_list if not _fail_items(c))
        note = (f"其中 {n_int} 例判定中断待重判（不计分母）" if n_int
                else "全部含失败判定行")
        return (
            f'<section class="case failtbl" id="{sec_id}">\n'
            f'  <div class="case-head"><h2>{title}（{len(cid_list)}）</h2>\n'
            f'    <span class="badge b-fail">FAIL × {len(cid_list)}</span>\n'
            f'    <span style="color:var(--muted);font-size:13px">{note} · 用例ID 点击跳转用例区段</span></div>\n'
            f'  <table class="items"><thead><tr>'
            f'<th style="width:{tbl_id_w}px">用例ID</th><th style="width:220px">用例名称</th>'
            f'<th>失败原因</th><th style="width:150px">关联issueID</th>'
            f'</tr></thead>\n  <tbody>{"".join(rows)}</tbody></table>\n'
            f'</section>\n')

    def _exec_section(entries, sec_id, title):
        buckets = {kind: [] for kind in OUTCOME_LABELS}
        for case in entries:
            buckets[case_outcome(case)[0]].append(case)
        rows = []
        for kind, label in OUTCOME_LABELS.items():
            if not buckets[kind]:
                continue
            color = "p-pass" if kind == "pass" else ("p-fail" if kind == "ux_fail" else "p-gated")
            pills = "".join(
                f'<a class="pill {color}" title="{e(case_outcome(c)[1])}" href="#case-{idx_map[c["case_id"]]}">{e(c["case_id"])}</a>'
                for c in buckets[kind])
            rows.append(f'<tr><td style="width:180px">{label}（{len(buckets[kind])}）</td><td><div class="pillwrap">{pills}</div></td></tr>')
        return (f'<section class="case" id="{sec_id}"><div class="case-head"><h2>{title}（{len(entries)}）</h2></div>'
                '<table class="items stat-tbl"><thead><tr><th>结果分类</th><th>用例</th></tr></thead>'
                f'<tbody>{"".join(rows)}</tbody></table></section>')

    exception_rows = []
    for case in cases:
        kind, reason = case_outcome(case)
        if kind not in ("execution_failure", "judgment_failure", "pending"):
            continue
        exception_rows.append(
            f'<tr><td><a href="#case-{idx_map[case["case_id"]]}">{e(case["case_id"])}</a></td>'
            f'<td>{OUTCOME_LABELS[kind]}</td><td>{e(reason)}</td></tr>')
    exception_section = (
        '<section class="case" id="execution-exceptions"><div class="case-head"><h2>执行与判定异常</h2></div>'
        '<p>以下为执行或判定流程问题，不作为有效UX缺陷展示；原始结果与统计口径保持不变。</p>'
        '<table class="items"><thead><tr><th>用例</th><th>分类</th><th>归因</th></tr></thead>'
        f'<tbody>{"".join(exception_rows)}</tbody></table></section>') if exception_rows else ""

    sections = "".join(render_case(c, i) for i, c in enumerate(cases))
    run_name = os.path.basename(os.path.abspath(run_dir))
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    # v2.2.25 审计②：model 兜底取首个非空判定——首用例 gated（model='-'）/
    # det-skip（model=None）时旧代码显示 '-' 或空；results 为空时旧代码 IndexError
    model = top.get("model") or ""
    if not model:
        for c in cases:
            if not c["result"]:
                continue
            for x in (c["result"].get("results") or []):
                if isinstance(x, dict) and x.get("model") and x.get("model") != "-":
                    model = x["model"]
                    break
            if model:
                break

    integrity_banner = ""
    if integrity_warnings:
        integrity_banner = (
            '<div class="integrity"><b>⚠ 报告完整性警告（INTEGRITY_WARN）</b>：'
            '以下用例顶层计数与逐项 verdict 重算不一致（局部重判/合并历史漂移），'
            '指标展示以 verdicts 明细为唯一事实源：<br>'
            + "<br>".join(e(w) for w in integrity_warnings[:20])
            + (f"<br>…共 {len(integrity_warnings)} 条" if len(integrity_warnings) > 20 else "")
            + "</div>")

    # ---- v2.2.96 模板组装：侧栏 / 双卡 / 四部分区 ----
    adap_int = sum(1 for c in adap_f if not _fail_items(c))
    uxh_int = sum(1 for c in uxh_f if not _fail_items(c))
    _adap_k = f"含中断待重判 {adap_int} · " if adap_int else ""
    _uxh_k = f"含中断待重判 {uxh_int} · " if uxh_int else ""
    _int_sfx = f" · 待判定 {case_pending_n} 例不计分母" if case_pending_n else ""

    sidebar = (
        '<aside class="sidebar">\n'
        f'  <div class="side-brand">{e(title)}<small>{e(run_name)}</small></div>\n'
        '  <nav class="side-nav">\n'
        '    <a href="#sec-overview">一 · 总览</a>\n'
        '    <a href="#sec-results">二 · 执行结果</a>\n'
        '    <div class="sub">\n'
        f'      <a href="#exec-adapt">ADAPT 用例（{len(adap)}）</a>\n'
        f'      <a href="#exec-uxh">UX-HEALTH 用例（{len(uxh)}）</a>\n'
        '    </div>\n'
        '    <a href="#sec-issues">三 · 问题用例明细</a>\n'
        '    <div class="sub">\n'
        f'      <a href="#fail-tbl-adapt">ADAPT 问题（{len(adap_f)}）</a>\n'
        f'      <a href="#fail-tbl-uxh">UX-HEALTH 问题（{len(uxh_f)}）</a>\n'
        '    </div>\n'
        '    <a href="#sec-cases">四 · 全部用例明细</a>\n'
        + ('    <div class="sub"><a href="#case-0">从首例开始浏览 ↓</a></div>\n' if cases else '')
        + '  </nav>\n'
        '</aside>\n')

    problem_cards = (
        '  <div class="metric"><div class="k">ADAPT 问题用例</div>'
        f'<div class="v fail"><a class="jump" href="#fail-tbl-adapt">{len(adap_f)}</a></div>'
        f'<div class="k">{_adap_k}点击数字跳转明细表</div></div>\n'
        '  <div class="metric"><div class="k">UX-HEALTH 问题用例</div>'
        f'<div class="v fail"><a class="jump" href="#fail-tbl-uxh">{len(uxh_f)}</a></div>'
        f'<div class="k">{_uxh_k}点击数字跳转明细表</div></div>')

    # v2.2.143 三色卡副行只留数据拆分与检测项对照（用户裁决 2026-10-27 复议：
    # 版本号记账与口径定义文案不进报告，全文在 CHANGELOG/SKILL.md）
    _triple_ext = ' / 待判定' if case_pending_n else ''
    _triple_ext_v = (f' / <span style="color:#d97706">{case_pending_n}</span>'
                     if case_pending_n else '')
    _fail_detail = ' · '.join(
        f"{label} {n}" for label, n in (('形态错误', error_n), ('登录墙', login_wall_n),
                                        ('已登录致目标消失', login_preempt_n)) if n)
    case_card_k1 = (f"UX判定未通过 {case_uxfail_n} · 执行失败或受阻 {case_execfail_n}"
                    + (f"（{_fail_detail}，明细见「执行与判定异常」）" if _fail_detail else ""))
    case_card_k2 = (f"检测项对照：通过 {passed} / 问题 {failed} / 跳过 {skipped} · {item_pass_rate}%")

    sec_overview_open = (
        '<section id="sec-overview" class="sec">\n'
        f'<h2 class="sec-title">一 · 总览<span class="cnt">实执行 {len(executed_cases)} / 生成 {len(cases)}'
        f' · 通过率 {pass_rate}%{_int_sfx}</span></h2>\n')

    sec_results = (
        '<section id="sec-results" class="sec">\n'
        f'<h2 class="sec-title">二 · 执行结果<span class="cnt">ADAPT {len(adap)} + UX-HEALTH {len(uxh)}'
        f' = {len(cases)} 用例 · 按状态分列，药丸点击跳转用例区段</span></h2>\n'
        + _exec_section(adap, "exec-adapt", "ADAPT 用例执行结果")
        + _exec_section(uxh, "exec-uxh", "UX-HEALTH 用例执行结果")
        + '</section>\n')

    sec_issues = (
        '<section id="sec-issues" class="sec">\n'
        f'<h2 class="sec-title">三 · 问题用例明细<span class="cnt">ADAPT {len(adap_f)} + UX-HEALTH {len(uxh_f)}'
        f' · 总览卡片数字点击跳转至此</span></h2>\n'
        + _fail_section(adap_f, "fail-tbl-adapt", "ADAPT 问题用例明细", 178)
        + _fail_section(uxh_f, "fail-tbl-uxh", "UX-HEALTH 问题用例明细", 254)
        + exception_section
        + '</section>\n')

    sec_cases_open = (
        '<section id="sec-cases" class="sec">\n'
        f'<h2 class="sec-title">四 · 全部用例明细<span class="cnt">{len(cases)} 例'
        f' · 含门禁跳过与中断态 · 依生成顺序排列</span></h2>\n')

    return f"""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>{e(title)} · {e(run_name)}</title><style>{CSS}</style></head>
<body><div class="layout">
{sidebar}<main class="wrap">
<header><h1>{e(title)}</h1>
<div class="sub">run：<b>{e(run_name)}</b> · 判定模型：<b>{e(model)}</b> · 生成时间：{now}
· hypium 引擎确定性执行 → 截图+布局树+检测项 prompt → 多模态 LLM 判定</div></header>
{integrity_banner}
{health_banner}
{sec_overview_open}<div class="metrics">
  <div class="metric"><div class="k">生成 / 实执行(测试用例)</div><div class="v">{len(cases)} / {len(executed_cases)}</div><div class="k">门禁跳过 {gated_n} · 环境受阻 {blocked_n} · 执行错误（形态·真实发现）{error_n}{' · ⚠ 滑动锚点异常 ' + str(swipe_warn_cases) if swipe_warn_cases else ''}</div></div>
  <div class="metric"><div class="k">检测项判定（实执行+形态错误）</div><div class="v">{total}</div><div class="k">不可达项 {blocked_items}（形态错误计入分母）{(' · 中断（待重判）' + str(interrupted_items) + ' 不计分母' if interrupted_items else '')}{(' · 页面不符（导航未达）' + str(page_mismatch_items) + ' 不计分母' if page_mismatch_items else '')}</div></div>
  <div class="metric"><div class="k">{'Adapt 用例通过率（跳过用例剔出分母）' if 'health_summary' in top else '用例通过率（跳过用例剔出分母）'}</div><div class="v {'pass' if pass_rate >= 100 else 'fail'}">{pass_rate}%</div><div class="k">通过 {case_pass_n} / 计分 {clc['judged']}{(' · 待判定 ' + str(case_pending_n) + ' 例剔出') if case_pending_n else ''}</div></div>
  <div class="metric"><div class="k">通过 / 问题 / 跳过（测试用例）{_triple_ext}</div><div class="v" style="font-size:18px"><span style="color:var(--pass)">{case_pass_n}</span> / <span style="color:var(--fail)">{case_fail_n}</span> / <span style="color:var(--skip)">{case_skip_n}</span>{_triple_ext_v}</div><div class="k">{case_card_k1}</div><div class="k">{case_card_k2}</div></div>
{problem_cards}
  <div class="metric"><div class="k">hypium 执行总耗时</div><div class="v" style="font-size:18px">{fmt_ms(exec_ms_total)}</div><div class="k">共 {rounds_total} 轮（含修复重试）</div></div>
  <div class="metric"><div class="k">LLM 判定总耗时</div><div class="v" style="font-size:18px">{fmt_ms(judge_ms)}</div></div>
  <div class="metric"><div class="k">LLM token 消耗</div><div class="v" style="font-size:18px">{fmt_tokens(tokens_total)}</div></div>
</div>
</section>
{sec_results}
{sec_issues}
{sec_cases_open}{sections}</section>
<footer>multi-form-test-pipeline · report_builder.py 生成 · 截图为相对路径引用，请保留 run 目录整体查看</footer>
</main></div><script>{JS}</script></body></html>"""


def main():
    ap = argparse.ArgumentParser(description="UX 检测可视化 HTML 报告生成器")
    ap.add_argument("--run-dir", required=True, help=".onemulti/output/run-xxx 目录")
    ap.add_argument("--out", default=None, help="输出 HTML 文件名（默认 run 目录下 04-ux-report.html）")
    ap.add_argument("--title", default="一多适配 UX 健康检测报告")
    args = ap.parse_args()

    out = args.out or os.path.join(args.run_dir, "04-ux-report.html")
    html_text = build_report(args.run_dir, args.title)
    with open(out, "w", encoding="utf-8") as f:
        f.write(html_text)
    print(f"报告已生成: {out}（{len(html_text) / 1024:.0f} KB）")
    # v2.2.112 契约：04 生成 = 收尾链终点（execution_audit --require-complete →
    # coverage-write → 本工具），run_state 置 completed；03 镜像同步。失败不阻断
    # 报告产物（Workflow 至少能读到 run-state.json 的最后心跳）。
    try:
        try:
            from .contract_status import complete_run_state
        except ImportError:
            from contract_status import complete_run_state
        complete_run_state(args.run_dir)
        report_path = os.path.join(args.run_dir, "03-ux-health-report.json")
        if os.path.isfile(report_path):
            with open(report_path, encoding="utf-8") as f:
                top03 = json.load(f)
            if isinstance(top03, dict) and top03.get("run_state") != "completed":
                top03["run_state"] = "completed"
                tmp03 = report_path + ".tmp"
                with open(tmp03, "w", encoding="utf-8") as f:
                    json.dump(top03, f, ensure_ascii=False, indent=2)
                os.replace(tmp03, report_path)
        print(f"run_state: completed（{os.path.join(args.run_dir, 'run-state.json')}）")
    except Exception as exc:
        print(f"[WARN] run_state 置 completed 失败：{exc}")


if __name__ == "__main__":
    main()
