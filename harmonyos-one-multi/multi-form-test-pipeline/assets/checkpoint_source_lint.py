#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
checkpoint_source_lint.py — ADAPT 用例 checkpoint 判据来源机械检查（第 3 层确定性拦截）

在阶段 2 写盘后、阶段 3 执行前运行。机械扫描 02-test-cases.json 的 ADAPT 用例，
检查 checkpoint / expected_result 是否含 xlsx 判定标准数值、是否用了笼统话术、是否复制自
禁止来源（verificationPlan.check / rootCause / proposal 等）、xlsx 数值是否实际被引用。
输出 lint 报告，违规用例标 compliance=unknown，供阶段 3 执行前检查读取并降级。

七类检查：
  ① 笼统话术   — checkpoint/expected_result 命中禁止话术清单（含比例协调/宽度合理/硬编码…）
  ② 缺官方数值 — checkpoint/expected_result 无任何数值模式（列数/span/offset/vp/TH/%…）
  ③ 疑似复制   — 逐字段与禁止来源文本词级 Jaccard 相似度 > 阈值
      · checkpoint 字段：阈值 0.6，② 同时失败时升硬（无数值+高相似=纯复制），否则软告警
      · expected_result 字段：阈值 0.5（更严，一行摘要更易逐字复制），**始终硬违规**
      · 比对源（v2.4 扩展）：spec 的 verificationIntent + rootCause
        + decisions.json 的 proposal / afterParams / changeSummary（需 --project-root）
      · v1.2：verificationPlan.check / verificationPoints / verificationIntent 是"测什么"意图
        来源（LEGIT_SOURCE_LABELS）。**xlsx 命中时**仍参与 ③ 比对（防有 xlsx 却抄 check）；
        **xlsx 未命中时**跳过——此时 check 是合法第二来源，比对会形成"用 check 兜底却被判
        复制"死循环
  ④ 域数值脱节 — checkpoint 引用的数值未出现在 ux-detection-items.json 中（v3.0：来源从域分册 .md 改为 xlsx JSON 索引；软告警）
  ⑤ 反例值     — 判据数值不在 ux-detection-items.json + 出现在 issue 的 rootCause/proposal/afterParams/
      changeSummary 中（v2.7 新增，硬违规）。针对"数值提取+措辞翻译"型污染：生成器
      把 rootCause 的反例值（如硬编码 72vp）翻译成"非硬编码 72vp"，措辞变了 ③ 拦不住，
      ② 因含数值也拦不住，④ 只是软告警；⑤ 精准命中"不在 xlsx 判定标准+来自被测对象"=反例值
      · v1.2：反例值源**仅** rootCause/proposal/afterParams/changeSummary（被测代码错误数值）。
        verificationPlan.check 等 legit 来源的数值是开发者声明的**目标值**（如 180vp 边距、
        单/双列），非反例值，永不计入 ⑤——这样新来源模型下产品声明数值合法通过
  ⑥ 断点覆盖   — spec 提及的断点有用例 test_steps checkpoint 未覆盖（v1.4 新增，硬违规）。
      针对"多断点只展开一个"：spec check/verifyStates 提了 N 个断点，用例只展开 M 个（M<N），
      漏的断点没生成 checkpoint 步骤。治本：新格式 spec 用 verifyStates 结构数组（按 issue
      form→orientation→breakpoint 派生），lint 纯结构比对；旧格式无 verifyStates 时回退正则
      从 check/verificationPoints 提断点。      可达性过滤 FORM_REACHABLE（v1.6：xl 纳入 tablet 可达集，
      xl 丢失也报硬违规——MateBook Fold/MatePad Edge 等大屏设备可达 xl ≥1440vp）
  ⑦ 判据保真   — 引用检测项判据原文含条件限定从句（默认/按声明值/自定义 breakpoints）
      而 checkpoint+expected_result 未保留任何限定词（v1.3 新增，软告警）。针对摘要
      转写丢分支条件：UX-06-01「sm 4 / md 8 / lg 12 列（GridRow 默认；工程自定义
      breakpoints 时按声明值）」被截成「md 8 列」→ 判定拿默认列数表机械对照非
      GridRow 布局 / 把横滑 Swiper 露边当栅格缺陷（EvalExercise run-20261008-152351
      ADAPT-FOLD 假 FAIL 两轮实证）。触发面窄：85 项判据仅 2 项含限定从句

合规判定：
  - 硬违规（① ② ③-expected_result ③-checkpoint+②失败 ⑤ ⑥）→ compliance=unknown
  - 软告警（③-checkpoint ②通过 / ④ / ⑦）→ 报告记录，compliance 不变

用法：
  python checkpoint_source_lint.py <run_dir> [--skill-root <skill_dir>] [--project-root <proj_dir>]

  run_dir        含 01-test-spec.json + 02-test-cases.json 的运行目录
  --skill-root   skill 根目录（定位 references/domain-checkpoints/），默认脚本上级目录
  --project-root 工程根目录（定位 decisions.json，读取 proposal/afterParams/changeSummary
                 加入 ③ 比对源）；未提供时尝试当前工作目录，找不到则跳过 decisions.json 字段

退出码：
  0 = 全部合规或有告警但无硬违规
  1 = 存在硬违规（compliance=unknown 的用例），已写报告
  2 = 输入文件缺失 / 解析失败

输出：
  <run_dir>/checkpoint-lint-report.json  机器可读报告（阶段 3 消费）
  stdout                                 人类可读摘要
"""
import json
import re
import sys
import argparse
from pathlib import Path
from datetime import datetime

# ──────────────────────────────────────────────
# 禁止话术清单（对齐 checkpoint-rules.md v2.4 禁止话术清单）
# ──────────────────────────────────────────────
BANNED_PHRASES = [
    # v1.0 原始清单
    "展示正确", "功能正常", "内容完整渲染", "字段信息齐全", "对应区块完整渲染", "正常显示",
    "数据一致", "显示无误", "渲染正确", "信息匹配", "页面正常", "交互响应", "内容同步",
    "默认加载完成", "加载成功", "显示正常", "响应正常",
    "适配正确", "布局正确", "适配正常", "适配良好", "一多正常",
    # v2.3 新增（无数值时的笼统填词）
    "比例协调", "宽度合理", "内容密度合理", "布局协调", "视觉协调", "不变形",
    # v2.7 新增（代码实现层词汇，非屏幕可观测事实——"硬编码"是代码审查概念，
    # droidrun 执行 agent 无 hdc shell/应用侧 API，"是不是硬编码的"不可观测）
    "硬编码", "写死", "固定值", "硬性", "硬性编码", "写死值",
]

# ──────────────────────────────────────────────
# 数值模式正则（布局/尺寸度量，非内容计数）
# ──────────────────────────────────────────────
NUMERIC_RE = re.compile(
    r'span\s*\d+'                    # span8, span 8
    r'|offset\s*\d+'                 # offset2, offset 2
    r'|\d+\s*vp'                     # 600vp, 600 vp
    r'|\d+\s*fp'                     # 10fp
    r'|\d+\s*列'                      # 3列, 3 列
    r'|[单双三四五六七八九十]+\s*列'   # 双列, 三列, 单列
    r'|\d+\s*格'                      # 8格, 12 格
    r'|TH-\d+'                       # TH-03
    r'|≥\s*\d+\s*%'                  # ≥50%
    r'|≤\s*\d+\s*%'                  # ≤5%
    r'|\d+\s*%'                      # 40%
    r'|\d+\s*/\s*\d+'                # 8/12, span8/12 → 匹配 8/12
    r'|\d+\s*[×x]\s*\d+'             # 24×24, 24x24
)

# ──────────────────────────────────────────────
# 阈值
# ──────────────────────────────────────────────
SIMILARITY_THRESHOLD = 0.6       # ③ checkpoint 字段词级 Jaccard 阈值
ER_SIMILARITY_THRESHOLD = 0.5    # ③ expected_result 字段阈值（更严：一行摘要更易逐字复制）

# ──────────────────────────────────────────────
# 设备类型可达断点集（基于 device-matrix 通用映射，⑥ 断点覆盖可达性过滤用）
# v1.6：xl 纳入 tablet 可达集——MateBook Fold(1831vp)/MatePad Edge(1642vp) 等大屏设备横屏可达 xl(≥1440vp)
# phone 只验 sm（直板机只验 sm 限制），foldable={sm,md}（双折叠），tablet={sm,md,lg,xl}
# ──────────────────────────────────────────────
FORM_REACHABLE = {
    "phone": {"sm"},
    "foldable": {"sm", "md"},
    "tablet": {"sm", "md", "lg", "xl"},
}

# ──────────────────────────────────────────────
# spec 阶段"测什么"意图来源（v1.2 新增）
# ──────────────────────────────────────────────
# 这些是 decisions.verificationPlan.check 的承载渠道（spec 阶段 check / verificationPoints
# / 归档 verificationIntent）。xlsx 未命中时它们是**合法第二来源**（产品声明数值如 180vp
# 边距、单/双列、1/2 张 banner 均源自此处），不再无条件视为 ③ 禁止比对源 / ⑤ 反例值来源。
# - ③ 相似度比对：仅在 xlsx 命中时对这些来源比对（防"有 xlsx 不用却抄 check"）；未命中跳过
# - ⑤ 反例值：永远不从这些来源取数值（它们不是被测代码的反例值，是开发者声明的目标值）
LEGIT_SOURCE_LABELS = {
    "verificationPlan.check",
    "verificationPoints",
    "verificationIntent",
}

# 断点标签正则（sm/md/lg/xl），⑥ 断点覆盖检查用
BREAKPOINT_RE = re.compile(r'(?<![a-z])(sm|md|lg|xl)(?![a-z])', re.IGNORECASE)

# 判据条件限定语模式（⑦ 判据保真，v1.3）：criteria 原文含此类从句（如 UX-06-01
# 「GridRow 默认；工程自定义 breakpoints 时按声明值」）而用例侧一个限定词都不保留
# → 摘要转写丢分支条件。限定词族：默认/声明/自定义，任一命中即视为已保留
CRITERIA_QUALIFIER_RE = re.compile(r'默认|声明|自定义')


def normalize_token(match_str: str) -> str:
    """归一化数值 token：去空格，统一小写。"""
    return re.sub(r'\s+', '', match_str).lower()


def extract_numeric_tokens(text: str) -> set:
    """从文本提取数值模式 token 集合（归一化后去重）。"""
    if not text:
        return set()
    return {normalize_token(m.group()) for m in NUMERIC_RE.finditer(text)}


def extract_breakpoint_tokens(text: str) -> set:
    """从文本提取断点标签 token（sm/md/lg/xl，小写去重）。用于⑥断点覆盖检查。"""
    if not text:
        return set()
    return {m.group().lower() for m in BREAKPOINT_RE.finditer(text)}


def check_banned_phrases(text: str) -> list:
    """检查文本是否命中禁止话术，返回命中词列表。"""
    if not text:
        return []
    return [p for p in BANNED_PHRASES if p in text]


def char_bigrams(text: str) -> set:
    """提取字符级二元组（中文无需分词器，bigram 近似词级相似度）。"""
    if not text or len(text) < 2:
        return set()
    return {text[i:i + 2] for i in range(len(text) - 1)}


def jaccard_similarity(set_a: set, set_b: set) -> float:
    """计算两个集合的 Jaccard 相似度。"""
    if not set_a or not set_b:
        return 0.0
    union = set_a | set_b
    if not union:
        return 0.0
    return len(set_a & set_b) / len(union)


def load_json(path) -> dict:
    """加载 JSON 文件，失败返回 None。path 可为 str 或 Path。"""
    try:
        with open(path, 'r', encoding='utf-8') as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def build_source_map(spec: dict, decisions: dict = None) -> dict:
    """
    构建 issueId → [{"text": str, "source": str}, ...] 映射（③ 比对源）。

    来源标签与覆盖范围：
      来自 spec（01-test-spec.json）：
        - verificationPlan.check     当前格式 verificationPlan[].check
        - verificationIntent          v1 归档格式 chainSource.verificationIntent
        - rootCause                   chainSource.rootCause
      来自 decisions.json（需 --project-root，v2.4 新增）：
        - proposal                    修改方案描述
        - afterParams                 修改后参数
        - changeSummary               变更摘要
        - rootCause                   根因（若 spec 未含则补入，去重）
    """
    mapping = {}
    if not spec:
        spec = {}

    # ── 从 spec 提取 ──
    for tp in spec.get("testPoints", []):
        if tp.get("category") != "ux-adapt":
            continue
        issue_id = tp.get("issueId", "")
        if not issue_id:
            continue
        sources = mapping.setdefault(issue_id, [])

        # verificationPlan[].check（当前格式）
        for vp in tp.get("verificationPlan", []):
            c = vp.get("check", "")
            if c and isinstance(c, str):
                sources.append({"text": c, "source": "verificationPlan.check"})

        # verificationPoints（spec 阶段判据，v2.7 纳入比对源——
        # expected_result 不应从 spec 阶段判据提取数值，否则也是自证变种）
        for vp in tp.get("verificationPoints", []):
            if isinstance(vp, str) and vp:
                sources.append({"text": vp, "source": "verificationPoints"})
            elif isinstance(vp, dict):
                txt = vp.get("check") or vp.get("description") or ""
                if txt and isinstance(txt, str):
                    sources.append({"text": txt, "source": "verificationPoints"})

        # chainSource.verificationIntent（v1 归档格式）
        cs = tp.get("chainSource", {})
        vi = cs.get("verificationIntent", "")
        if vi and isinstance(vi, str):
            sources.append({"text": vi, "source": "verificationIntent"})

        # chainSource.rootCause
        rc = cs.get("rootCause", "")
        if rc and isinstance(rc, str):
            sources.append({"text": rc, "source": "rootCause"})

    # ── 从 decisions.json 补充（proposal / afterParams / changeSummary / rootCause 去重）──
    if decisions:
        for issue in decisions.get("issues", []):
            issue_id = issue.get("issueId", "")
            if not issue_id:
                continue
            sources = mapping.setdefault(issue_id, [])
            existing_sources = {s["source"] for s in sources}

            for field_name in ("proposal", "afterParams", "changeSummary"):
                val = issue.get(field_name, "")
                if val and isinstance(val, str) and field_name not in existing_sources:
                    sources.append({"text": val, "source": field_name})

            # rootCause 去重：spec 已有则不重复加入
            rc = issue.get("rootCause", "")
            if rc and isinstance(rc, str) and "rootCause" not in existing_sources:
                sources.append({"text": rc, "source": "rootCause"})

    return mapping


def build_verify_states_map(spec: dict) -> dict:
    """
    构建 (issueId, form) -> verifyStates 数组 映射（⑥ 结构版比对源）。
    新格式 spec 在 verificationPlan 项含 verifyStates 数组；旧格式无此字段
    返回空列表，⑥ 回退到正则从 check/verificationPoints 提断点。
    """
    mapping = {}
    if not spec:
        spec = {}
    for tp in spec.get("testPoints", []):
        if tp.get("category") != "ux-adapt":
            continue
        issue_id = tp.get("issueId", "")
        if not issue_id:
            continue
        for vp in tp.get("verificationPlan", []):
            form = vp.get("form", "")
            states = vp.get("verifyStates", [])
            check = vp.get("check", "")
            if issue_id and form:
                mapping[(issue_id, form)] = {
                    "states": states if isinstance(states, list) else [],
                    "check": check if isinstance(check, str) else "",
                }
    return mapping


def build_xlsx_hit_map(spec: dict) -> dict:
    """
    构建 issueId → bool 映射（v1.2 新增）：测试点是否绑定 uxItemIds（命中 xlsx 检测项）。

    决定 ③ 是否对 verificationPlan.check 等 legit 来源做相似度比对：
      - 命中（True）  → check 仍是禁止比对源（有 xlsx 标准却抄 check = 偷懒，③ 仍判）
      - 未命中（False）→ check 是合法第二来源，③ 跳过比对（避免"用 check 兜底却被判复制"死循环）
    ux-adapt 测试点 1 issue = 1 测试点（SKILL.md 原则），issueId→uxItemIds 单值。
    """
    mapping = {}
    if not spec:
        return mapping
    for tp in spec.get("testPoints", []):
        if tp.get("category") != "ux-adapt":
            continue
        iid = tp.get("issueId", "")
        if iid:
            mapping[iid] = bool(tp.get("uxItemIds", []))
    return mapping


def load_detection_items_index(domain_dir: Path) -> dict:
    """加载 ux-detection-items.json 索引 {itemId: item}（⑦ 判据保真用）。缺文件返回空。"""
    data = load_json(domain_dir / "ux-detection-items.json")
    if not data:
        return {}
    return {item.get("id", ""): item for item in data.get("items", []) if item.get("id")}


def build_ux_criteria_map(spec: dict, items_index: dict) -> dict:
    """
    构建 issueId → [{"id","criteria"}] 映射（⑦ 判据保真用，v1.3 新增）：
    spec uxItemIds 引用的检测项判据原文，供限定从句保留检查比对。
    """
    mapping = {}
    if not spec:
        return mapping
    for tp in spec.get("testPoints", []):
        if tp.get("category") != "ux-adapt":
            continue
        iid = tp.get("issueId", "")
        refs = []
        for uxid in tp.get("uxItemIds", []) or []:
            item = items_index.get(uxid)
            if item:
                refs.append({"id": uxid, "criteria": item.get("criteria", "") or ""})
        if iid and refs:
            mapping[iid] = refs
    return mapping


def load_decisions(spec: dict, project_root) -> dict:
    """
    尝试加载 decisions.json（读取 proposal/afterParams/changeSummary 加入 ③ 比对源）。
    路径解析：project_root / spec.source.decisions。
    project_root 可为 str/Path/None；None 时尝试当前工作目录。
    找不到时返回 None（回退到仅 spec 比对源，向后兼容）。
    """
    if not spec:
        return None
    decisions_rel = spec.get("source", {}).get("decisions", "")
    if not decisions_rel:
        return None

    if project_root:
        root = Path(project_root)
    else:
        root = Path.cwd()

    decisions_path = root / decisions_rel
    return load_json(decisions_path)


def load_domain_tokens(domain: str, domain_dir: Path) -> set:
    """从 ux-detection-items.json 提取所有数值模式 token（v3.0：来源从域分册 .md 改为 xlsx JSON 索引）。
    按 domain 对应的 xlsx 分类匹配检测项，提取判定标准中的数值。"""
    if not domain:
        return set()
    # v3.0: 从 ux-detection-items.json 取判定标准
    json_path = domain_dir / "ux-detection-items.json"
    if not json_path.exists():
        # 回退到域分册 .md（兼容旧数据）
        md_path = domain_dir / f"{domain}.md"
        if not md_path.exists():
            return set()
        try:
            text = md_path.read_text(encoding='utf-8')
        except Exception:
            return set()
        return extract_numeric_tokens(text)
    try:
        import json
        data = json.loads(json_path.read_text(encoding='utf-8'))
    except Exception:
        return set()
    # domain → xlsx 分类映射（v3.0：与 ux-detection-items.json 的 domainToCategories 一致，含交叉映射）
    domain_to_categories = {
        "size-layout": ["基础体验", "自适应布局", "响应式布局"],
        "global-adaptation": ["基础体验", "交互易用", "布局合理美观", "元服务专项"],
        "avoid-area": ["安全区避让"],
        "window-form": ["多设备窗口"],
        "fold-form": ["折叠开合", "阔折叠专项"],
        "orientation": ["折叠开合", "响应式布局"],  # v3.0 补全：orientation 也覆盖响应式布局（UX-06-08 纵向断点适配）
        "immersive-text": ["沉浸与文本"],
    }
    categories = domain_to_categories.get(domain, [])
    tokens = set()
    for item in data.get("items", []):
        if item.get("category", "") in categories:
            criteria = item.get("criteria", "")
            tokens.update(extract_numeric_tokens(criteria))
    return tokens


def lint_adapt_case(case: dict, source_map: dict, domain_dir: Path, verify_states_map: dict = None, xlsx_hit_map: dict = None, ux_criteria_map: dict = None) -> dict:
    """
    对单个 ADAPT 用例执行七类检查，返回 lint 结果字典。
    v1.2：③/⑤ 对 verificationPlan.check 等 legit 来源按 xlsx 命中情况分别处理（见 LEGIT_SOURCE_LABELS）。
    v1.3：⑦ 判据保真（软告警）——引用检测项判据含条件限定从句而用例侧未保留。
    """
    case_id = case.get("id", "")
    issue_id = case.get("issueId", "")
    domain = case.get("domain", "")
    xlsx_hit = bool((xlsx_hit_map or {}).get(issue_id, False))

    # 收集该用例所有 checkpoint + expected_result 文本
    checkpoint_texts = []
    for i, step in enumerate(case.get("test_steps", [])):
        cp = step.get("checkpoint", "")
        if cp:
            checkpoint_texts.append({"field": f"checkpoint[{i}]", "text": cp, "is_er": False})
    er = case.get("expected_result", "")
    if er:
        checkpoint_texts.append({"field": "expected_result", "text": er, "is_er": True})

    all_text = " ".join(t["text"] for t in checkpoint_texts)

    violations = []  # 硬违规
    warnings = []   # 软告警

    # ① 笼统话术检查
    for item in checkpoint_texts:
        hits = check_banned_phrases(item["text"])
        for phrase in hits:
            violations.append({
                "type": "banned-phrase",
                "severity": "hard",
                "phrase": phrase,
                "field": item["field"],
                "message": f"命中禁止话术「{phrase}」（{item['field']}），无数值判据填充"
            })

    # ② 缺官方数值检查
    case_tokens = extract_numeric_tokens(all_text)
    has_numeric = bool(case_tokens)
    if not has_numeric:
        violations.append({
            "type": "missing-numeric",
            "severity": "hard",
            "fields": [t["field"] for t in checkpoint_texts],
            "message": "checkpoint + expected_result 无任何数值模式（栅格/span/offset/vp/TH/%…），判据不可观测"
        })

    # ③ 疑似复制自述检查（逐字段，expected_result 专属阈值 + 硬违规）
    # v1.2：verificationPlan.check / verificationPoints / verificationIntent 是"测什么"意图来源，
    # xlsx 未命中时作合法第二来源（产品声明数值），跳过比对；命中时仍比对（防有 xlsx 却抄 check）
    source_list = source_map.get(issue_id, [])
    if source_list:
        for item in checkpoint_texts:
            is_er = item["is_er"]
            threshold = ER_SIMILARITY_THRESHOLD if is_er else SIMILARITY_THRESHOLD
            field_bigrams = char_bigrams(item["text"])

            best_sim = 0.0
            best_source_text = ""
            best_source_label = ""
            for src in source_list:
                # 未命中 xlsx 时，legit 来源是合法第二来源，不计入 ③ 相似度比对
                if not xlsx_hit and src["source"] in LEGIT_SOURCE_LABELS:
                    continue
                sim = jaccard_similarity(field_bigrams, char_bigrams(src["text"]))
                if sim > best_sim:
                    best_sim = sim
                    best_source_text = src["text"][:80] + "…" if len(src["text"]) > 80 else src["text"]
                    best_source_label = src["source"]

            if best_sim > threshold:
                entry = {
                    "type": "copy-from-check",
                    "similarity": round(best_sim, 3),
                    "threshold": threshold,
                    "sourceType": best_source_label,
                    "source": best_source_text,
                    "field": item["field"],
                    "message": f"{item['field']} 与禁止来源({best_source_label})相似度 {best_sim:.2f} > {threshold}，疑似直接复制自述"
                }
                if is_er:
                    # expected_result 抄自述 = 始终硬违规（最终判据自证，有数值也不行）
                    entry["severity"] = "hard"
                    violations.append(entry)
                elif not has_numeric:
                    # checkpoint + ②失败 = 硬（无数值 + 高相似 = 纯复制）
                    entry["severity"] = "hard"
                    violations.append(entry)
                else:
                    # checkpoint + ②通过 = 软告警
                    entry["severity"] = "soft"
                    warnings.append(entry)

    # ④ 域数值脱节检查（软告警，不强制 unknown）
    domain_tokens = set()
    if case_tokens and domain:
        domain_tokens = load_domain_tokens(domain, domain_dir)
        if domain_tokens:
            cited = case_tokens & domain_tokens
            if not cited:
                warnings.append({
                    "type": "domain-value-missing",
                    "severity": "soft",
                    "domain": domain,
                    "caseTokens": sorted(case_tokens),
                    "message": f"checkpoint 数值 {sorted(case_tokens)} 未出现在域分册 {domain}.md 中（ruleId 与判据可能脱节）"
                })

    # ⑤ 反例值检查（v2.7 新增，硬违规；v1.2 收窄反例值源范围）
    # 判据数值不在域分册 + 出现在被测对象自述文本中
    # → 取自 rootCause/proposal/afterParams/changeSummary 的反例值（如"非硬编码 72vp"的 72vp），
    #   自证，硬违规。措辞翻译型污染 ③ 拦不住、② 因含数值也拦不住，④ 只是软告警；
    #   ⑤ 精准命中"不在域分册+来自被测对象自述"=反例值
    # v1.2：verificationPlan.check/verificationPoints/verificationIntent 是"测什么"意图/产品声明
    #   目标值（如 180vp 边距、单/双列），**不是反例值**——其数值合法，永远不计入反例值源。
    #   反例值只取 proposal/rootCause/afterParams/changeSummary（被测代码的错误数值）
    if case_tokens:
        # 收集该 issue 被测对象自述文本的数值 token → {token: source_label}（legit 来源排除）
        anti_source_tokens = {}
        for src in source_map.get(issue_id, []):
            if src["source"] in LEGIT_SOURCE_LABELS:
                continue  # v1.2：legit 来源的数值是目标值，非反例值
            for tok in extract_numeric_tokens(src["text"]):
                anti_source_tokens.setdefault(tok, src["source"])
        # 判据数值不在域分册 且 命中被测对象自述 → 反例值硬违规
        # 只对固定尺寸类（vp/fp）做检查——被测代码的反例值特征是"硬编码的固定尺寸"
        # （如 72vp 高度/328vp 宽度/104vp 卡片高）。span/offset/列数/格/%/TH 是合法布局
        # 参数，域分册只列推荐示例值（span8/offset2）无法涵盖全部合法组合（span6/offset3
        # 也合法），不作为反例值候选，避免误报合法栅格用法
        for tok in sorted(case_tokens):
            if tok in domain_tokens:
                continue  # 域分册有，合法
            if not re.search(r'(vp|fp)', tok):
                continue  # 非 vp/fp 尺寸类，是合法布局参数，跳过
            if tok in anti_source_tokens:
                violations.append({
                    "type": "anti-value",
                    "severity": "hard",
                    "token": tok,
                    "sourceField": anti_source_tokens[tok],
                    "field": "checkpoint/expected_result",
                    "message": (
                        f"判据数值 {tok} 来自禁止来源 {anti_source_tokens[tok]}"
                        f"（被测对象反例值），应改用域分册正向数值或降级 compliance=unknown"
                    )
                })

    # ⑥ breakpoint-coverage 断点覆盖检查（v1.4 结构版，旧格式回退正则）
    # 防止"多断点只展开一个"：spec 提及的断点有用例 checkpoint 没覆盖 → 硬违规。
    # 治本：新格式 spec 用 verifyStates 结构数组；旧格式无该字段时回退正则从
    # check/verificationPoints 提断点（兼容存量 spec）
    form = case.get("form", "")
    reachable = FORM_REACHABLE.get(form, set())
    # 用例 checkpoint + expected_result 覆盖的断点集 B
    case_bp_tokens = set()
    for step in case.get("test_steps", []):
        case_bp_tokens |= extract_breakpoint_tokens(step.get("checkpoint", ""))
    case_bp_tokens |= extract_breakpoint_tokens(case.get("expected_result", ""))

    # spec 提及断点集 A（verifyStates 结构版 或 旧格式回退正则）
    vp_entry = (verify_states_map or {}).get((issue_id, form), {})
    verify_states = vp_entry.get("states", []) if isinstance(vp_entry, dict) else []
    spec_bp_tokens = set()
    if verify_states:
        # 结构版：从 verifyStates 数组读 breakpoint（按 form 项精确匹配，不跨 form）
        for st in verify_states:
            bp = st.get("breakpoint", "") if isinstance(st, dict) else ""
            if bp:
                spec_bp_tokens.add(bp.lower())
    else:
        # 旧格式回退正则：从该 (issueId, form) 项的 check 提断点（按 form 精确，不跨 form 项，
        # 避免 foldable 项的 sm 被误算给 tablet 用例）
        check_text = vp_entry.get("check", "") if isinstance(vp_entry, dict) else ""
        spec_bp_tokens = extract_breakpoint_tokens(check_text)

    # 漏断点 = (A - B) ∩ reachable（可达性过滤，v1.6：xl 纳入 tablet 可达集，xl 丢失也报硬违规）
    missing = (spec_bp_tokens - case_bp_tokens) & reachable
    for bp in sorted(missing):
        violations.append({
            "type": "breakpoint-coverage",
            "severity": "hard",
            "breakpoint": bp,
            "form": form,
            "source": "verifyStates" if verify_states else "check-regex-fallback",
            "field": "test_steps.checkpoint",
            "message": (
                f"spec 提及断点 {bp}（{form} 可达）但 test_steps checkpoint 未覆盖，"
                f"需补 {bp} 断点下的 checkpoint 步骤（来源："
                + ("verifyStates 结构" if verify_states else "check 正则回退") + "）"
            )
        })

    # ⑦ 判据保真检查（v1.3 新增，软告警）——EvalExercise run-20261008-152351 实证回灌
    # 判据原文带条件限定从句（默认/按声明值/自定义 breakpoints）而 checkpoint+
    # expected_result 未保留任何限定词 → 摘要转写丢分支条件：判定侧拿默认列数表
    # 机械对照非 GridRow 布局，或把横滑 Swiper 露边当栅格缺陷（UX-06-01 截成
    # 「md 8 列」致 ADAPT-FOLD 假 FAIL 两轮）。软告警起步：限定词语义级检查无法
    # 字面穷举，观察误报一轮后再定是否升硬违规。
    qual_items = [
        ref["id"] for ref in (ux_criteria_map or {}).get(issue_id, [])
        if CRITERIA_QUALIFIER_RE.search(ref.get("criteria", ""))
    ]
    if qual_items and not CRITERIA_QUALIFIER_RE.search(all_text):
        warnings.append({
            "type": "criteria-qualifier-lost",
            "severity": "soft",
            "items": qual_items,
            "field": "checkpoint/expected_result",
            "message": (
                f"引用检测项 {qual_items} 判据含条件限定从句（默认/按声明值/自定义），"
                f"但 checkpoint+expected_result 未保留任何限定词——转写截断会让判定拿默认值"
                f"机械对照（run-20261008-152351：UX-06-01 截成「md 8 列」致假 FAIL），"
                f"需补条件分支或确认窄域豁免理由"
            )
        })

    compliance = "unknown" if violations else "ok"
    return {
        "caseId": case_id,
        "issueId": issue_id,
        "domain": domain,
        "xlsxHit": xlsx_hit,
        "sourceTier": "xlsx" if xlsx_hit else "decisions",
        "compliance": compliance,
        "violations": violations,
        "warnings": warnings,
    }


def lint_run(run_dir: Path, skill_root: Path, project_root=None) -> dict:
    """对一个 run 目录执行完整 lint。返回报告字典。"""
    spec_path = run_dir / "01-test-spec.json"
    cases_path = run_dir / "02-test-cases.json"
    domain_dir = skill_root / "references" / "domain-checkpoints"

    spec = load_json(spec_path)
    cases = load_json(cases_path)

    if cases is None:
        return {"error": f"无法加载 02-test-cases.json：{cases_path}"}

    spec_available = spec is not None and spec != {}
    decisions = None
    decisions_available = False

    if spec_available:
        decisions = load_decisions(spec, project_root)
        decisions_available = decisions is not None
        source_map = build_source_map(spec, decisions)
        verify_states_map = build_verify_states_map(spec)
        xlsx_hit_map = build_xlsx_hit_map(spec)
        ux_criteria_map = build_ux_criteria_map(spec, load_detection_items_index(domain_dir))
    else:
        source_map = {}
        verify_states_map = {}
        xlsx_hit_map = {}
        ux_criteria_map = {}

    adapt_cases = cases.get("adaptTestCases", [])
    case_results = []
    for case in adapt_cases:
        case_results.append(lint_adapt_case(case, source_map, domain_dir, verify_states_map, xlsx_hit_map, ux_criteria_map))

    # 汇总统计
    total = len(case_results)
    ok_count = sum(1 for c in case_results if c["compliance"] == "ok")
    unknown_count = sum(1 for c in case_results if c["compliance"] == "unknown")
    violation_counts = {}
    for c in case_results:
        for v in c["violations"]:
            violation_counts[v["type"]] = violation_counts.get(v["type"], 0) + 1
    warning_counts = {}
    for c in case_results:
        for w in c["warnings"]:
            warning_counts[w["type"]] = warning_counts.get(w["type"], 0) + 1
    # v1.2：来源层分布——xlsx 命中 vs decisions 兜底，便于看合法第二来源用了多少
    tier_counts = {"xlsx": 0, "decisions": 0}
    tier_ok = {"xlsx": 0, "decisions": 0}
    for c in case_results:
        tier = c.get("sourceTier", "decisions")
        tier_counts[tier] = tier_counts.get(tier, 0) + 1
        if c["compliance"] == "ok":
            tier_ok[tier] = tier_ok.get(tier, 0) + 1

    report = {
        "lintVersion": "1.3",
        "lintedAt": datetime.now().isoformat(timespec="seconds"),
        "runDir": str(run_dir),
        "specAvailable": spec_available,
        "decisionsAvailable": decisions_available,
        "domainDir": str(domain_dir),
        "summary": {
            "totalAdaptCases": total,
            "compliantOk": ok_count,
            "complianceUnknown": unknown_count,
            "sourceTier": {"xlsx": tier_counts["xlsx"], "decisions": tier_counts["decisions"]},
            "sourceTierOk": {"xlsx": tier_ok["xlsx"], "decisions": tier_ok["decisions"]},
            "violations": violation_counts,
            "warnings": warning_counts,
        },
        "cases": case_results,
    }
    return report


def print_summary(report: dict):
    """打印人类可读摘要到 stdout。"""
    s = report["summary"]
    print("=" * 60)
    print("checkpoint_source_lint.py — ADAPT 用例判据来源检查报告 v1.3")
    print("=" * 60)
    print(f"运行目录: {report['runDir']}")
    print(f"spec 可用: {'是' if report['specAvailable'] else '否（跳过复制检测 ③）'}")
    print(f"decisions.json: {'已加载（proposal/afterParams/changeSummary 加入比对源）' if report.get('decisionsAvailable') else '未加载（仅 spec 内 check/rootCause 比对源）'}")
    print()
    print(f"ADAPT 用例总数: {s['totalAdaptCases']}")
    print(f"  合规 (ok):           {s['compliantOk']}")
    print(f"  降级 (unknown):     {s['complianceUnknown']}")
    st = s.get("sourceTier", {})
    stok = s.get("sourceTierOk", {})
    print(f"  来源层: xlsx={st.get('xlsx',0)}（ok {stok.get('xlsx',0)}）  decisions兜底={st.get('decisions',0)}（ok {stok.get('decisions',0)}）")
    print()

    if s["violations"]:
        print("硬违规（→ compliance=unknown）:")
        for vtype, count in sorted(s["violations"].items()):
            labels = {
                "banned-phrase": "① 笼统话术",
                "missing-numeric": "② 缺官方数值",
                "copy-from-check": "③ 疑似复制（硬）",
                "anti-value": "⑤ 反例值（取自被测对象）",
                "breakpoint-coverage": "⑥ 断点覆盖（多断点漏展开）",
            }
            print(f"  {labels.get(vtype, vtype)}: {count} 条")
    else:
        print("硬违规: 无")

    if s["warnings"]:
        print()
        print("软告警（compliance 不变，供人工复核）:")
        for wtype, count in sorted(s["warnings"].items()):
            labels = {
                "copy-from-check": "③ 疑似复制（软）",
                "domain-value-missing": "④ 域数值脱节",
                "criteria-qualifier-lost": "⑦ 判据保真（限定语丢失）",
            }
            print(f"  {labels.get(wtype, wtype)}: {count} 条")
    print()

    # 逐用例明细
    for c in report["cases"]:
        status = "OK" if c["compliance"] == "ok" else "UNKNOWN"
        print(f"  [{status}] {c['caseId']}  (domain={c['domain']})")
        for v in c["violations"]:
            print(f"    违规: {v['message']}")
        for w in c["warnings"]:
            print(f"    告警: {w['message']}")
    print("=" * 60)


def main():
    parser = argparse.ArgumentParser(
        description="ADAPT 用例 checkpoint 判据来源机械检查"
    )
    parser.add_argument("run_dir", help="含 01-test-spec.json + 02-test-cases.json 的运行目录")
    parser.add_argument(
        "--skill-root",
        default=None,
        help="skill 根目录（定位 references/domain-checkpoints/），默认脚本上级目录"
    )
    parser.add_argument(
        "--project-root",
        default=None,
        help="工程根目录（定位 decisions.json，读取 proposal/afterParams/changeSummary 加入 ③ 比对源）；"
             "未提供时尝试当前工作目录，找不到则跳过"
    )
    args = parser.parse_args()

    run_dir = Path(args.run_dir).resolve()
    if args.skill_root:
        skill_root = Path(args.skill_root).resolve()
    else:
        skill_root = Path(__file__).resolve().parent.parent

    if not run_dir.exists():
        print(f"错误: 运行目录不存在: {run_dir}", file=sys.stderr)
        sys.exit(2)

    report = lint_run(run_dir, skill_root, args.project_root)

    if "error" in report:
        print(f"错误: {report['error']}", file=sys.stderr)
        sys.exit(2)

    # 写机器可读报告
    report_path = run_dir / "checkpoint-lint-report.json"
    with open(report_path, 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    # 打印摘要
    print_summary(report)
    print(f"报告已写入: {report_path}")

    # 退出码：有硬违规 → 1，否则 → 0
    has_hard = report["summary"]["complianceUnknown"] > 0
    sys.exit(1 if has_hard else 0)


if __name__ == "__main__":
    main()
