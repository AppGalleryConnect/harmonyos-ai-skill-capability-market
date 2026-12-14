# -*- coding: utf-8 -*-
"""生成期检查导航、登录态、锚点及显式证据引用。证据角色与数量由所选 UX Skill 的 --check-input 校验；不按截图文件名前缀判断覆盖。"""

import argparse
import ast
import glob
import json
import os
import re
import sys
try:
    from .navigation_policy import navigation_errors
except ImportError:
    from navigation_policy import navigation_errors
from datetime import datetime

# GBK 控制台自愈（v2.2.22 D2）：chcp 936 下 print 中文直接 UnicodeEncodeError 崩断执行链
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

# B13（v2.2.22）：脚本直连 UiDriver 的两种形态——from hypium import 行含 UiDriver、
# 非注释行的 UiDriver( 调用。(?<![\w.]) 排除带前缀误报；模板 docstring 第 7 条措辞
# 刻意规避这两种字面形态，防 lint 自噬
RAW_UIDRIVER = re.compile(r"from\s+hypium\s+import\s+[^#\n]*\bUiDriver\b|(?<![\w.])UiDriver\s*\(")


def _raw_uidriver_hits(script_text: str) -> list:
    """B13：脚本直连 UiDriver 的命中行（strip 后），只查非注释行。"""
    return [ln.strip() for ln in script_text.splitlines()
            if not ln.lstrip().startswith("#") and RAW_UIDRIVER.search(ln)]


# v2.2.55：模板占位符残留——{{ 全大写/下划线 }} 形态（script_template 占位符词法），
# 不匹配单花括 f-string/dict 字面量防误报；(?s) 不需要（占位符不跨行）
TEMPLATE_PLACEHOLDER = re.compile(r"\{\{\s*[A-Z][A-Z0-9_]*\s*\}\}")

# v2.2.63 nav_policy（run-20261008-191002 事故回灌）：裸坐标点击——选择器点击传
# BY.*，坐标点击传 (x, y) 元组，`\.driver\.click\(\s*\(` 即元组字面量起点。事故
# 形态：40 份脚本全部内嵌 arrow_tap helper（屏幕右缘猜坐标 w-25 打「文本+右箭头」
# 行的箭头），8 份实际调用、点击全部落入 50px 内容边距空白，onClick 永不触发——
# 4 用例整程停留首页，判定层无页面身份核验，静默产出 16 个假 pass。
RAW_COORD_CLICK = re.compile(r"\.driver\.click\(\s*\(")
# 守卫标记：guard_navigation(...) 在场 = 坐标兜底点击后有人断言页面翻转
GUARD_CALL = re.compile(r"guard_navigation\s*\(")

# v2.2.64 登录态前置（弹窗治理方案升维）：loginState 三态契约——默认 loggedIn
# （case.json 缺字段=loggedIn，历史 run 兼容），anonymous 仅当检测目标就是登录
# 场景（判据/页面命中信号词：UX-H-05 登录弹窗类/ADAPT 登录页适配类）。默认登录
# 的世界里登录面板是被撞墙惰性治理翻越/消灭的环境态（v2.2.98 置态层退役）；anonymous 用例的
# 登录面板才是检测对象——生成期显式声明 + 此处机械校验双向一致。
LOGIN_ANON_SIGNAL_RE = re.compile(
    r"登录页|登录面板|登录弹窗|一键登录|未登录|[帐账]号登录|登录入口|注册页")
LOGIN_WALL_ACTION_RE = re.compile(r"收藏|点赞|评论|下单|关注|订阅|购买|加入购物车|预约")
# 行首锚定（注释行不含）：模板 {{NAV_POPUP_CLEAR}} 行内注释提及 clear_popups 字样
# 不得被误认为真实调用
CLEAR_POPUP_CALL = re.compile(r"^[ \t]*runner\.clear_popups\s*\(", re.M)
AUTO_LOGIN_OFF_LINE = re.compile(r"^[ \t]*runner\.auto_clear_login\s*=\s*False", re.M)
# v2.2.99 anchor_policy：负向存在性信号与容器/组件锚点词（子句级判定）
NEG_EXISTENCE_RE = re.compile(
    r"无指示器|指示器[^，。；、]{0,8}(关闭|隐藏|不显示|移除)|无[^，。；、]{0,4}圆点")
ANCHOR_SCOPE_RE = re.compile(
    r"Swiper|轮播|容器|banner|Banner|BANNER|组件内|区域内|TabBar|导航栏|列表|网格")
_DEF_LINE_RE = re.compile(r"^\s*def\s+([A-Za-z_]\w*)\s*\(")
_MAIN_NAMES = ("main",)


def _func_blocks(script_text: str):
    """按 def 行切块 → ([(name, start, end)], lines)。行号 0 基、end 不含；
    块尾 = 下一 def 或文件尾（嵌套 def 罕见于生成脚本，定位「坐标点击落在哪个
    函数」粒度够用）。"""
    lines = script_text.splitlines()
    marks = []
    for i, ln in enumerate(lines):
        m = _DEF_LINE_RE.match(ln)
        if m:
            marks.append((m.group(1), i))
    blocks = [(name, i, (marks[j + 1][1] if j + 1 < len(marks) else len(lines)))
              for j, (name, i) in enumerate(marks)]
    return blocks, lines


def _func_called(lines: list, name: str, def_line: int) -> bool:
    """识别直接调用与传给调用方的回调引用；注释、字符串、单纯赋值不算。"""
    try:
        tree = ast.parse("\n".join(lines))
    except SyntaxError:
        return False  # 语法错误由生成期门禁单独报告。
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        refs = [node.func, *node.args, *(kw.value for kw in node.keywords)]
        if any(isinstance(ref, ast.Name) and ref.id == name for ref in refs):
            return True
    return False


def _nav_policy_findings(script_text: str, run_dir: str) -> list:
    """v2.2.63 nav_policy 三查（对全部用例，含代码断言路径）：

    ① 活代码裸坐标点击无同函数 guard_navigation 守卫 → `raw_coord_click`（默认
      硬违规；run 目录存在非空 id-supplement.md = 坐标兜底已在 3-0b 备案 → 降软，
      但守卫仍必须有）——坐标猜算对边距/密度/形态零免疫，事故实测点击落空白、
      onClick 不触发、整例停留离开页 4×4 pass 假绿
    ② 仅死 helper 里出现裸坐标点击 → `dead_coord_helper`（软）——死代码藏危险
      模式：arrow_tap 在 40 份脚本里只有 8 份实调，全班潜伏一次生成器回退
    ③ 任何未被调用的 helper → `dead_helper`（软）——模板冗余清理提示

    返回 [{intent, level, note}]；滑动坐标豁免（swipe 本就是坐标 API，
    RAW_COORD_CLICK 只匹配 click 不匹配 swipe）。"""
    findings = []
    blocks, lines = _func_blocks(script_text)
    supp_path = os.path.join(run_dir, "id-supplement.md")
    id_supp = os.path.isfile(supp_path) and os.path.getsize(supp_path) > 0

    def _coord_note(where, guarded_missing=True):
        base = (f"{where}裸坐标点击 driver.click((x,y))"
                + ("且无 guard_navigation 守卫" if guarded_missing else "")
                + "——坐标猜算对内容边距/密度/形态零免疫（run-191002 实证：点击落 "
                  "50px 边距空白、onClick 不触发、整例停留离开页假绿）；处方：树相对"
                  "定位 runner.click_sibling_image(锚点文本) + runner.guard_navigation("
                  "gone/appear) 断言页面翻转，或对入口补 .id() 后 BY.id 点击")
        if guarded_missing and id_supp:
            base += "（检测到 id-supplement.md：坐标兜底已备案降为软告警，守卫仍必须补）"
        return base

    for name, start, end in blocks:
        block = lines[start:end]
        has_coord = any(RAW_COORD_CLICK.search(ln) for ln in block)
        guarded = any(GUARD_CALL.search(ln) for ln in block)
        called = _func_called(lines, name, start)
        if has_coord and not called and name not in _MAIN_NAMES:
            findings.append({"intent": "dead_coord_helper", "level": "soft",
                             "note": f"helper {name}() 含裸坐标点击但从未被调用——"
                                     "死代码藏危险模式（事故链：arrow_tap 猜坐标落边距"
                                     "致 4 用例假绿）；删除或改 click_sibling_image"
                                     " + guard_navigation"})
            continue
        if has_coord and not guarded and (called or name in _MAIN_NAMES):
            findings.append({"intent": "raw_coord_click",
                             "level": "soft" if id_supp else "hard",
                             "note": _coord_note(f"helper {name}() ")})
        if not called and not has_coord and name not in _MAIN_NAMES \
                and not name.startswith("__"):
            findings.append({"intent": "dead_helper", "level": "soft",
                             "note": f"helper {name}() 从未被调用——生成模板冗余，"
                                     "建议清理（防危险模式借死代码潜伏）"})

    # 模块顶层（首个 def 之前：import/全局语句）的坐标点击视为活代码同查
    top_end = blocks[0][1] if blocks else len(lines)
    top_block = lines[:top_end]
    if any(RAW_COORD_CLICK.search(ln) for ln in top_block) \
            and not any(GUARD_CALL.search(ln) for ln in top_block):
        findings.append({"intent": "raw_coord_click",
                         "level": "soft" if id_supp else "hard",
                         "note": _coord_note("模块顶层 ")})
    return findings


def _login_policy_findings(case: dict, script_text: str) -> list:
    """v2.2.64 登录态前置三查（对全部用例——登录态契约与判定路径无关）：

    ① loginwall_no_clear（硬）：loggedIn 用例 test_steps 含登录墙高发动作
      （收藏/点赞/评论/下单/关注/订阅/购买…）且动作后仍有后续步骤，但脚本全篇
      零 clear_popups() 调用——中途登录墙无治理兜底（弹窗目标用例排除：判据含
      「弹窗」的编排是「触发→捕获→关闭」，弹窗就是检测目标，禁插清理）
    ② login_state_mismatch（硬）：判据/页面命中登录场景信号（登录页/一键登录/
      登录面板/未登录…）但 loginState=loggedIn——已登录态会把检测目标
      （登录面板）消灭（v2.2.98 C 层启动探测按 fail 归因），用例注定空转；
      生成期必须显式落 anonymous。反向
      loginState=anonymous 但无任何登录信号 → 软告警 login_anon_unmotivated
      （疑似漏判据或误标——匿名批要 bm clean+批排序成本，误标不便宜）
    ③ anonymous_cleanup（硬）：loginState=anonymous 的脚本显式调用 clear_popups()
      （登录类治理已关但全类清理仍会清掉检测目标——anonymous 用例生成时禁插
      任何显式清理，privacy 类由 start_app 收尾 auto_clear〔仅跳登录类〕承接）
      或缺 auto_clear_login=False 护栏行（模板 {{LOGIN_STATE_INIT}} 漏填）

    返回 [{intent, level, note}]。"""
    findings = []
    ls = str((case.get("preconditions") or {}).get("loginState") or case.get("loginState") or "any").strip()
    crit = criteria_text(case)
    text = crit + " " + json.dumps(case.get("page"), ensure_ascii=False)
    has_signal = bool(LOGIN_ANON_SIGNAL_RE.search(text))
    has_clear = bool(CLEAR_POPUP_CALL.search(script_text))

    if has_signal and ls == "loggedIn":
        findings.append({
            "intent": "login_state_mismatch", "level": "hard",
            "note": "判据/页面命中登录场景信号但 loginState=loggedIn——已登录态会把"
                    "检测目标（登录面板/登录页）消灭（v2.2.98 C 层启动探测按 fail 归因），"
                    "用例注定空转；case.json 落 loginState=anonymous 并排入匿名批"
                    "（纯排序最前，前置置态已退役）"})
    if ls == "anonymous" and not has_signal:
        findings.append({
            "intent": "login_anon_unmotivated", "level": "soft",
            "note": "loginState=anonymous 但判据/页面无登录场景信号——匿名批有 "
                    "bm clean+批排序成本；疑似漏判据或误标，确认检测目标确是"
                    "登录场景（登录页/一键登录/登录弹窗）再保留声明"})

    steps = case.get("test_steps") or []
    wall_hit = any(
        (isinstance(s, dict) and (LOGIN_WALL_ACTION_RE.search(str(s.get("action") or ""))
                                  or LOGIN_WALL_ACTION_RE.search(str(s.get("checkpoint") or ""))))
        for s in steps[:-1])  # 动作后仍有步骤（末步动作无需清场）
    if ls == "loggedIn" and wall_hit and "弹窗" not in crit and not has_clear:
        findings.append({
            "intent": "loginwall_no_clear", "level": "hard",
            "note": "test_steps 含登录墙高发动作（收藏/点赞/评论/下单/关注…）且"
                    "动作后有后续步骤，但脚本零 clear_popups() 调用——动作触发的"
                    "登录墙/链式弹窗无治理兜底（导航层 {{NAV_POPUP_CLEAR}} 或动作"
                    "后显式清理至少其一；触发即捕获的弹窗目标编排除外）"})

    if ls == "anonymous":
        if has_clear:
            findings.append({
                "intent": "anonymous_cleanup", "level": "hard",
                "note": "loginState=anonymous 的脚本显式调用 clear_popups()——会"
                        "清掉检测目标（登录面板）；anonymous 用例禁插任何显式"
                        "清理，privacy/权限类由 start_app 收尾 auto_clear 承接"
                        "（auto_clear_login=False 只跳登录类）"})
        if not AUTO_LOGIN_OFF_LINE.search(script_text):
            findings.append({
                "intent": "anonymous_login_guard_missing", "level": "hard",
                "note": "loginState=anonymous 但脚本缺 auto_clear_login=False 护卫"
                        "行（模板 {{LOGIN_STATE_INIT}} 漏填）——start_app 收尾的"
                        "登录类自动治理会点掉检测目标（一键登录键被自动点）"})
    return findings


def _checkpoint_anchor_findings(case: dict) -> list:
    """v2.2.99 负向存在性检查锚定查（对全部用例）：

    检查点/expected 的**子句**（，。；、分隔）命中负向存在性信号（无指示器/
    指示器关闭/无圆点…）但同子句无容器/组件锚点 → 硬违规
    unanchored_negative_check——「指示器圆点关闭」这类无锚检查项进判定后，
    LLM 全截图猎取目标形状，系统胶囊/状态栏 glyph 会被认成应用元素
    （run-20261013-163359 ADAPT-SIZE-002-FOLD 误判回灌：复合检查点被逐
    意图拆分后「指示器圆点关闭」子句丢失 Banner 语境，顶部 sceneboard 胶囊
    3 灰 glyph 被认成 Swiper 默认指示器判 fail）。生成期把锚点写进子句
    （如「Banner 轮播容器内无指示器圆点」），判定证据天然有界。

    返回 [{intent, level, note}]。"""
    findings = []
    clauses = []
    for s in case.get("test_steps") or []:
        if isinstance(s, dict) and s.get("checkpoint"):
            clauses.append(str(s["checkpoint"]))
    for det in case.get("detectionItems") or []:
        if isinstance(det, dict):
            clauses.extend(str(x) for x in (det.get("checkpoints") or []) if x)
            if det.get("expected"):
                clauses.append(str(det["expected"]))
    seen = set()
    for text in clauses:
        for seg in re.split(r"[，。；、\n]", text):
            seg = seg.strip()
            if not seg or seg in seen:
                continue
            if NEG_EXISTENCE_RE.search(seg) and not ANCHOR_SCOPE_RE.search(seg):
                seen.add(seg)
                findings.append({
                    "intent": "unanchored_negative_check", "level": "hard",
                    "note": "负向存在性子句「%s」无容器/组件锚点——判定时目标"
                            "形状会全截图猎取，系统胶囊/状态栏 glyph 易被误认成"
                            "应用元素（run-20261013-163359 ADAPT-SIZE-002-FOLD "
                            "误判回灌）；改写为「XX 容器/组件内无 XX」形态"
                            "（如「Banner 轮播容器内无指示器圆点」）" % seg[:60]})
    return findings


def _placeholder_hits(script_text: str) -> list:
    """v2.2.55：模板占位符残留 token（去重保序）。"""
    seen, hits = set(), []
    for m in TEMPLATE_PLACEHOLDER.finditer(script_text):
        tok = m.group(0)
        if tok not in seen:
            seen.add(tok)
            hits.append(tok)
    return hits


def _syntax_error(script_path: str, script_text: str):
    """v2.2.56：生成期语法门禁——compile() 只解析不执行，SyntaxError 返回定位串；
    未定义名（NameError）是运行期语义，静态不可判不查。"""
    try:
        compile(script_text, script_path, "exec")
        return None
    except SyntaxError as e:
        src = (e.text or "").strip()[:60]
        return f"line {e.lineno}: {e.msg}" + (f": {src}" if src else "")


def load_item_ids(prompts_path: str):
    """A7②：prompt 库 items 的 id 集合。返回 (ids, None) 或 (None, 原因)——库缺失/
    结构异常时降级软告警（lint 不因自身依赖卡死生成链）。"""
    try:
        with open(prompts_path, encoding="utf-8") as f:
            d = json.load(f)
    except (json.JSONDecodeError, OSError) as e:
        return None, f"prompt 库读取失败（A7② 检查降级）: {e}"
    items = d.get("items") if isinstance(d, dict) else d
    if isinstance(items, dict):
        return set(items.keys()), None
    if isinstance(items, list):
        return {it.get("id") for it in items if isinstance(it, dict) and it.get("id")}, None
    return None, f"items 节结构非 list/dict（A7② 检查降级）: {type(items).__name__}"


def _ref_item_ids(detection_items) -> list:
    """A7②：detectionItems 里的引用型条目 id——字符串形式，或无 prompt/checkpoints
    内联判据的裸对象（如 {"itemId": "UX-H-05"}）。带内联判据的 ADAPT 对象是合法
    内联检测项（llm_judge 语义：itemId 不在库 → 直接判定），不检查。"""
    refs = []
    for entry in detection_items or []:
        if isinstance(entry, str):
            refs.append(entry)
        elif isinstance(entry, dict) and entry.get("itemId") \
                and not entry.get("prompt") and not entry.get("checkpoints"):
            refs.append(entry["itemId"])
    return refs


def criteria_text(case: dict) -> str:
    """用例全部判据文本：title + test_steps（checkpoint+action）+ detectionItems 序列化。
    detectionItems 为 ID 字符串引用时序列化不含判据词，自然不触发（判据在 prompt 库，由固定编排覆盖）。"""
    parts = [case.get("title", "")]
    for s in case.get("test_steps") or []:
        parts.append(s.get("checkpoint", ""))
        parts.append(s.get("action", ""))
    det = case.get("detectionItems")
    if det:
        parts.append(json.dumps(det, ensure_ascii=False))
    return " ".join(p for p in parts if p)


def lint_run(run_dir: str, prompts_path: str = None) -> dict:
    report = {"generated_at": datetime.now().isoformat(timespec="seconds"),
              "run_dir": run_dir, "cases_scanned": 0, "cases_skipped": 0,
              "violations": [], "warnings": [], "ok": True}
    item_ids, ids_err = (None, None)
    if prompts_path:
        item_ids, ids_err = load_item_ids(prompts_path)
        if ids_err:
            report["warnings"].append({"case_id": "-", "intent": "prompts_unavailable",
                                       "note": ids_err, "captures_in_script": []})
    for case_dir in sorted(glob.glob(os.path.join(run_dir, "cases", "*"))):
        if not os.path.isdir(case_dir):
            continue
        cj_path = os.path.join(case_dir, "case.json")
        script_path = os.path.join(case_dir, "hypium_script.py")
        if not (os.path.isfile(cj_path) and os.path.isfile(script_path)):
            continue
        with open(cj_path, encoding="utf-8") as f:
            case = json.load(f)
        with open(script_path, encoding="utf-8") as f:
            script_text = f.read()
        case_id = case.get("caseId") or os.path.basename(case_dir)

        # B13：raw UiDriver 对全部用例检查（含代码断言路径——直连绕过 runner 的危害
        # 与判定输入无关，是执行质量问题）
        for hit in _raw_uidriver_hits(script_text):
            report["violations"].append({"case_id": case_id, "intent": "raw_uidriver",
                                         "note": "脚本直接使用 UiDriver（必须经 HypiumCaseRunner——"
                                                 f"窗口栈治理/弹窗清理/调试轮覆盖全在 lib）: {hit[:100]}",
                                         "captures_in_script": []})

        # v2.2.55：模板占位符残留对全部用例检查（在 detectionItems 分流 continue 之前——
        # 漏替换与判定路径无关，纯代码断言路径同样执行必败）
        for tok in _placeholder_hits(script_text):
            report["violations"].append({"case_id": case_id, "intent": "placeholder_residue",
                                         "note": f"模板占位符 {tok} 未替换——转换填充逻辑漏填，"
                                                 "执行必败（语法错/NameError 晚一轮才在真机暴露）；"
                                                 "修复转换脚本并重新生成本用例",
                                         "captures_in_script": []})

        # v2.2.56：语法门禁对全部用例检查——过不了 compile() 的脚本执行器第一轮必炸
        # （SyntaxError 栈直接 rc≠0）；生成期零成本拦截（内置 compile 不起进程）
        syn = _syntax_error(script_path, script_text)
        if syn:
            report["violations"].append({"case_id": case_id, "intent": "syntax_error",
                                         "note": f"脚本语法错误（{syn}）——执行器第一轮必炸；"
                                                 "修复转换脚本并重新生成本用例",
                                         "captures_in_script": []})

        # v2.2.112 contract：ADAPT 契约字段（verifyStates 透传 + item_id 确定性 +
        # stateMap 一致——开发流水线按 issueId+form+checkId/item_id 多轮关联）
        if str(case_id).startswith("ADAPT-"):
            _vs = case.get("verifyStates")
            if not isinstance(_vs, list) or not _vs or any(not isinstance(v, dict) for v in _vs):
                report["violations"].append({
                    "case_id": case_id, "intent": "missing_verify_states",
                    "note": "ADAPT 用例缺 verifyStates（spec verificationPlan 项透传，"
                            "v2.2.112 契约）——开发流水线按计划形态关联需要结构化字段，"
                            "不从动作文本提取；补透传后重新生成本用例",
                    "captures_in_script": []})
            _sm = case.get("stateMap")
            if isinstance(_sm, dict) and _sm:
                _cps = set()
                for _entry in case.get("detectionItems") or []:
                    if isinstance(_entry, dict):
                        for _cp in _entry.get("checkpoints") or []:
                            if isinstance(_cp, str):
                                _cps.add(_cp)
                _orphans = [k for k in _sm if k not in _cps]
                if _orphans:
                    report["violations"].append({
                        "case_id": case_id, "intent": "state_map_orphan",
                        "note": "stateMap 含未在 detectionItems.checkpoints 声明的键："
                                + "、".join(_orphans[:5])
                                + "——分形态 join 将落空，修正转换产物",
                        "captures_in_script": []})
            elif isinstance(_vs, list) and _vs:
                report["warnings"].append({
                    "case_id": case_id, "intent": "state_map_missing",
                    "note": "ADAPT 用例有 verifyStates 但缺 stateMap——契约 "
                            "state_results 不可用（降级为用例级四态）；转换时按"
                            " checkpoint→所属形态 标注（见 stage3 契约产物节）",
                    "captures_in_script": []})
            for _idx, _entry in enumerate(case.get("detectionItems") or []):
                if not isinstance(_entry, dict):
                    report["violations"].append({
                        "case_id": case_id, "intent": "adapt_detection_item_not_object",
                        "note": f"detectionItems[{_idx}] 必须为对象形态（ADAPT 内联判据）"
                                "且 itemId 用 {caseId}-CP{序号} 确定性派生",
                        "captures_in_script": []})
                    continue
                _iid = str(_entry.get("itemId") or "")
                if not re.fullmatch(re.escape(str(case_id)) + r"-CP\d+", _iid):
                    report["violations"].append({
                        "case_id": case_id, "intent": "non_deterministic_item_id",
                        "note": f"detectionItems[{_idx}].itemId='{_iid}' 不符合确定性规则 "
                                f"{case_id}-CP{{序号}}——多轮关联要求 item_id 跨轮一致"
                                "（v2.2.112 契约），修正转换产物",
                        "captures_in_script": []})

        # v2.2.63 nav_policy：导航点击策略三查（对全部用例——错页证据与判定路径
        # 无关，是执行质量问题；raw_coord_click 硬违规把 run-191002 类「坐标猜算
        # 落边距、onClick 不触发、整例停留离开页」生成缺陷拦在执行前，零真机成本）
        try:
            target_errors = navigation_errors(script_text)
        except SyntaxError:
            target_errors = []  # 原有语法检查单独报告。
        for note in target_errors:
            report["violations"].append({"case_id": case_id, "intent": "target_page_guard",
                                         "note": note, "captures_in_script": []})
        for f in _nav_policy_findings(script_text, run_dir):
            finding = {"case_id": case_id, "intent": f["intent"],
                       "note": f["note"], "captures_in_script": []}
            (report["violations"] if f["level"] == "hard"
             else report["warnings"]).append(finding)

        # v2.2.64 login_policy：登录态前置三查（对全部用例——loginState 契约与
        # 判定路径无关；mismatch/no_clear 把「检测目标被前置消灭」「中途登录墙无
        # 兜底」两类生成缺陷拦在执行前）
        for f in _login_policy_findings(case, script_text):
            finding = {"case_id": case_id, "intent": f["intent"],
                       "note": f["note"], "captures_in_script": []}
            (report["violations"] if f["level"] == "hard"
             else report["warnings"]).append(finding)

        # v2.2.99 anchor_policy：负向存在性检查锚定查（对全部用例——无锚子句
        # 进判定后目标形状全截图猎取，系统 UI 污染易被误认成应用元素；
        # 判定侧配套：llm_judge 系统 UI 区域机器注记 v2.2.99）
        for f in _checkpoint_anchor_findings(case):
            finding = {"case_id": case_id, "intent": f["intent"],
                       "note": f["note"], "captures_in_script": []}
            (report["violations"] if f["level"] == "hard"
             else report["warnings"]).append(finding)

        if not case.get("detectionItems"):
            # v2.2.31：ADAPT 用例缺失 detectionItems → 硬违规（判据全在 checkpoints 里，
            # 缺失=零判定输入；judge 侧显式 fail 兜底，此处生成期拦截进修复循环）；
            # 无检测项的代码断言用例不进入UX采集校验。
            if str(case.get("category", "")).lower().startswith("ux-adapt") or case_id.startswith("ADAPT-"):
                report["violations"].append({
                    "case_id": case_id, "intent": "missing_detection_items",
                    "note": "ADAPT 用例 detectionItems 缺失/为空——阶段3转换必须内联 "
                            "checkpoints/expected（对象形态）；缺失时判定期将显式 fail "
                            "（已拦截静默降级 UX-HEALTH 全集假判定）",
                    "captures_in_script": []})
            else:
                report["cases_skipped"] += 1  # 无UX判定输入
            continue
        report["cases_scanned"] += 1

        # v2.2.57：detectionItems 条目形状校验——非 str 且非「带非空 itemId 的 dict」
        # → 硬违规。itemId 是转换期新造合成 ID（02 无此字段、无上游可抄），LLM 透传
        # 有源字段时最易丢；llm_judge 对无 itemId 的 dict 落「无法解析」分支判定期
        # 显式 fail（成本已付）——生成期机械拦截。契约通用，非仅 ADAPT
        for idx, entry in enumerate(case["detectionItems"]):
            if isinstance(entry, dict) and str(entry.get("itemId") or "").strip():
                continue
            what = (f"对象缺/空 itemId（keys: {sorted(entry.keys())}）"
                    if isinstance(entry, dict) else f"非法类型 {type(entry).__name__}")
            report["violations"].append({
                "case_id": case_id, "intent": "malformed_detection_item",
                "note": f"detectionItems[{idx}] {what}——llm_judge 无法解析该条目（判定"
                        "期显式 fail）；转换时对象必须带 itemId（合成 ID 如 \"ADAPT-CP\" "
                        "即可——judge 按内联检测项直接判定，itemId 只是归档标签）；修复"
                        "转换脚本并重新生成本用例",
                "captures_in_script": []})

        # A7②：引用型条目的 itemId 必须在 prompt 库存在（未知 id 判定层无判据可用）
        if item_ids is not None:
            for ref in _ref_item_ids(case["detectionItems"]):
                if ref not in item_ids:
                    report["violations"].append({"case_id": case_id, "intent": "unknown_item_id",
                                                 "note": f"detectionItems 引用 {ref} 不在 prompt 库"
                                                         "——判定期无判据可用会被静默吞掉",
                                                 "captures_in_script": []})

        # Evidence semantics belong to the selected UX Skill. Check only producer references here.
        points = case.get("capturePoints") or []
        ids = [p.get("id") for p in points if isinstance(p, dict)]
        if case.get("evidence_schema") != "ux-judge.evidence/v1" or not ids or any(not isinstance(i, str) or not i.strip() for i in ids) or len(set(ids)) != len(ids):
            report["violations"].append({"case_id":case_id,"intent":"invalid_capture_plan","note":"先按所选UX Skill契约声明唯一capturePoints与evidence_schema","captures_in_script":[]})
            continue
        for entry in case["detectionItems"]:
            bindings = entry.get("evidence") if isinstance(entry, dict) else None
            if not isinstance(bindings, dict) or not bindings or any(not isinstance(refs, list) or not refs or any(not isinstance(ref, str) or ref not in ids for ref in refs) for refs in bindings.values()):
                report["violations"].append({"case_id":case_id,"intent":"invalid_evidence_reference","note":"检测项必须显式引用本用例采集点；角色语义由UX Skill预检","captures_in_script":[]})
        import ast
        try:
            calls = [n for n in ast.walk(ast.parse(script_text)) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr == "capture"]
        except SyntaxError:
            calls = []  # Existing syntax guard reports this separately.
        if not calls:
            report["violations"].append({"case_id":case_id,"intent":"missing_capture","note":"脚本无capture调用","captures_in_script":[]})
        for call in calls:
            keyword = next((k.value for k in call.keywords if k.arg == "capture_id"), None)
            if keyword is None or (isinstance(keyword, ast.Constant) and keyword.value not in ids):
                report["violations"].append({"case_id":case_id,"intent":"invalid_capture_call","note":"capture必须显式传入已声明capture_id；动态ID由Runner运行时校验","captures_in_script":[]})
    report["ok"] = not report["violations"]
    # v2.2.63：零用例扫描=路径打错/run 未生成，静默 rc=0 会把「没查」当「查过没问题」
    # （本次回归实测：cases/ 不存在时 glob 空、扫描 0 条、PASS 假绿）——门禁自身
    # 必须诚实失败
    if report["cases_scanned"] + report["cases_skipped"] == 0 and not report["violations"]:
        report["violations"].append({
            "case_id": "-", "intent": "no_cases_scanned",
            "note": f"未扫到任何用例（{run_dir} 下 cases/*/case.json+hypium_script.py "
                    "为零）——run 目录路径打错或产物未生成；「没查」不能当「查过」",
            "captures_in_script": []})
        report["ok"] = False
    return report


def main():
    ap = argparse.ArgumentParser(description="场景覆盖度 lint：判据意图 ↔ 脚本捕获点静态比对")
    # v2.2.61：位置参数与 --run-dir 等价（与 checkpoint_source_lint CLI 形态对齐，
    # 消除两条 lint 一个吃位置参数一个只吃 flag 的记忆成本）
    ap.add_argument("run_dir_pos", nargs="?", help=".onemulti/output/run-xxx 目录（位置参数，与 --run-dir 等价）")
    ap.add_argument("--run-dir", dest="run_dir_flag", default=None, help=".onemulti/output/run-xxx 目录")
    ap.add_argument("--prompts", help="可选显式检测项库；缺省仅校验一多编排结构")
    args = ap.parse_args()

    run_dir = args.run_dir_flag or args.run_dir_pos
    if not run_dir:
        ap.error("run_dir 必填：位置参数或 --run-dir 二选一")

    report = lint_run(run_dir, args.prompts)
    out = os.path.join(run_dir, "scenario-coverage-lint-report.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    print(f"扫描 {report['cases_scanned']} 条用例（跳过代码断言路径 {report['cases_skipped']} 条）")
    for v in report["violations"]:
        print(f"[硬违规] {v['case_id']} 缺 {v['intent']} 编排 —— {v['note']}")
    for w in report["warnings"]:
        print(f"[软告警] {w['case_id']} 疑缺 {w['intent']} 编排 —— {w['note']}")
    print(f"结果: {'PASS（无硬违规）' if report['ok'] else 'FAIL'} · 报告: {out}")
    sys.exit(0 if report["ok"] else 1)


if __name__ == "__main__":
    main()
