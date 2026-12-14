# -*- coding: utf-8 -*-
"""llm_judge.py —— 一多 UX 检测判定作业组装与落盘（subagent 模式，v2.2.4）

判定模型 = 宿主平台的当前模型（subagent 判定），本脚本零模型直调：
  ① --emit-jobs       组装判定作业清单（prompt + 图片引用 + 压缩布局树 + 回答
                       契约 + 确定性预判/续判过滤）→ judgment-jobs.json
  ② subagent 答题      宿主 Agent 派发 subagent：读清单 → 看图 → 按契约作答 →
                       写 subagent-answers.json（本脚本不参与）
  ③ --ingest-answers  校验回答（schema/身份/覆盖面/verdict/审计链）→ judgments/
                       + result.json（method="subagent"，tokens=0）→ run 布局时刷 03

历史（≤2.2.3）：OpenAI 兼容 API 直调 + config.yaml 三级解析/占位桩闸——随「平台
无 config 输入口」约束整体退役（裁决 2026-10-27，演进记录见 CHANGELOG 2.2.4）。

用法：
  python llm_judge.py --case-dir <cases/X> --emit-jobs [--items id,id] [--rejudge] [--no-det-skip]
  python llm_judge.py --case-dir <cases/X> --ingest-answers [--answers <file>]
  python llm_judge.py --case-dir <cases/X> --check-input              # 零模型证据预检
  python llm_judge.py --run-dir <output/run-xxx> --refresh-only       # 零模型只刷新 03

断点续判（v2.2.24 A2 语义不变）：judgments/<item_id>.json 合法且晚于 captures.json
定稿 → emit 进 resumable 不发作业；ingest 并入汇总（标 resumed）。--rejudge 强制
全量重判（附加补证据重判指令）。输入指纹（v2.2.25 审计①）语义不变；ingest 还校验
judgment-jobs.json 晚于 captures.json（组包后证据被替换 → 拒绝落盘重新 emit）。

确定性预判（零判定作业，emit 直接产出）：UX-H-04 布局树无输入节点 skip
（--no-det-skip 逃生）、检测项配置缺失 fail、无可用截图捕获记录 skip、证据环境
受阻（E3/A9 形态错配/前台非被测应用/无证据）blocked——前三者进 jobs.prejudged，
env_block 直接写 blocked result.json。

证据选择：必须由 case.json 声明角色到 capture_id 的显式引用，不按文件名或 tag 推断。

单位口径（v2.2.53 语义不变）：判据 vp 确定性换算附注 + 【单位口径】注入块 +
SYSTEM_PROMPT 全局规则 6；density 取 captures 实测，缺失 → 显式声明未换算、
禁止猜系数。组包产物与 API 模式单请求消息同构（判定输入零变化）。

audit 泛化重判（v2.2.24 A6 语义适配）：ingest 落盘后 needs_rejudge 项不自动重判
——上层按 --items <id> --rejudge 重新 emit（带补证据指令）→ subagent 重答 → 再
ingest；UX-H-03 背景豁免类警告的重判作业自动附加四项条件复核指令（同 API 模式）。
重判翻转且原判带 audit 警告 → 保原判标 rejudge_conflict（A6 语义：单次重判采样噪声
不否决原判定）；prompt 库/标准更新类强制重判（原判无 audit 警告）直接采纳新判。

判定输出（每用例 judgments/{item_id}.json）：
  { "item_id", "item_name", "verdict": "pass|fail|skip", "reason",
    "checks": [{"intent","verdict","evidence"}],       # 审计链：逐意图结论，pass 也必须有
    "issues": [{"type","location","description","screenshot"}], "confidence",
    "model": "subagent", "method": "subagent", "audit_warning"? }
  result.json：ux-judge.result/v1 + method: "subagent" + tokens 全 0（裁决
  2026-10-27：subagent 真实用量不回流本脚本，固定 0 防误读，报告以 method 字段
  区分判定方式）。interrupted 在 subagent 模式不可达——infra 失败 = 不 ingest
  （result.json 缺席即待判定），不再写中断占位 fail。

detectionItems 必须是含 itemId 和 evidence 的对象数组。库外自定义项需提供
checkpoints 或 prompt。所有用例必须声明显式证据引用；不支持字符串条目或
默认全库判定。
"""

import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone

# GBK 控制台自愈（v2.2.22 D2）：chcp 936 下 print 中文直接 UnicodeEncodeError 崩断执行链，
# 头部统一兜底（errors=replace 保证永不因编码中断）
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

DEFAULT_PROMPTS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ux_judge_prompts.json")
SKILL_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

def read_prompt_file(path):
    """Read prompt text verbatim; whitespace is part of the model input."""
    with open(path, encoding="utf-8") as stream:
        text = stream.read()
    if not text.strip():
        raise ValueError(f"Prompt file is empty: {path}")
    return text


def load_prompt_library(path):
    """Resolve prompt_file relative to the selected JSON library."""
    with open(path, encoding="utf-8") as stream:
        library = json.load(stream)
    items = library if isinstance(library, list) else library.get("items", [])
    for item in items:
        if "prompt_file" in item:
            if "prompt" in item:
                raise ValueError(f"Choose prompt_file or prompt, not both: {item.get('id')}")
            reference = item["prompt_file"]
            if not isinstance(reference, str) or not reference.strip():
                raise ValueError(f"Invalid prompt_file: {item.get('id')}")
            item["prompt"] = read_prompt_file(os.path.join(os.path.dirname(os.path.abspath(path)), reference))
    return items


# 判定通用系统提示：角色 + 全局强制规则（来源 assets/agent_ux_health.md，判定相关子集）
SYSTEM_PROMPT = read_prompt_file(os.path.join(os.path.dirname(DEFAULT_PROMPTS_FILE), "prompts", "system.md"))

# ADAPT 用例级判据——意图清单模式（主路径）：checkpoints 即检测意图（02 用例 test_steps
# 逐条透传），组包时确定性展开为编号清单。意图边界在生成侧固定，不依赖 LLM 判定时现场
# 拆分——两次判定的 checks 可 diff、可回归。
INTENT_LIST_DIRECTIVE = """
【判定方法】上方【检测意图清单】是本检测项的全部验证意图：
1. 逐条输出 checks 元素：{"intent": "意图复述", "verdict": "pass|fail|skip", "evidence": "具体证据（元素名+位置+数值，注明依据哪张截图）"}；
2. 总体 verdict = 意图中最差者（fail > skip > pass）；
3. 意图判 skip 时 evidence 说明不可判定的原因（如"该形态未捕获截图"）。"""

# ADAPT 用例级判据——整段 prompt 模式（兼容路径）：仅当 case.json 未提供 checkpoints
# 清单时使用，由 LLM 现场拆分意图（新转换的 case.json 不应走此路径）
INTENT_SPLIT_DIRECTIVE = """
【复合判据处理规则】本检测项的判定标准包含多个独立验证意图（分号/句号/括号注记分隔）：
1. 先把判定标准拆解为编号意图清单，每条必须是单一、可独立判定的陈述；
2. 逐意图输出 checks 元素：{"intent": "意图复述", "verdict": "pass|fail|skip", "evidence": "具体证据（元素名+位置+数值，注明依据哪张截图）"}；
3. 总体 verdict = 意图中最差者（fail > skip > pass）；
4. 意图判 skip 时 evidence 说明不可判定的原因（如"该形态未捕获截图"）。"""

# 设计基准对照判定指令（v2.2.14，高保真基准图接线）：case.json 声明 baseline_image 时，
# 基准图作为第 1 张输入，判定范式从「阈值猜预期」升级为「对照设计基准」。
# 实验实证（eval-v2 Calendar C1/C2，2026-09-20）：纯文字判据 0 命中的结构性缺陷
# （单列未铺展/卡片固定窄宽）加基准图后 3 意图全命中，证据为「基准 vs 实机」双向描述。
BASELINE_COMPARE_DIRECTIVE = """
【对照判定方法】（第 1 张图为**设计基准图**——目标形态下的预期效果；其余为实机截图。
结构性对照，非像素级）：
1. 逐项比对结构要素：内容列数/栅格划分、主要卡片的宽度与铺展方式、导航形态、
   两侧留白比例、文字与卡片的相对大小关系；
2. 设计与实现允许工程性微差（字体细节、间距像素、装饰元素）——判 pass 的标准是
   结构性一致（上述结构要素全部对得上）；
3. 任何结构要素显著偏离基准（基准多列而实机单列拉满、基准铺展而实机大片留白、
   基准卡宽自适应而实机固定窄条）→ 该意图 fail，evidence 写明「基准 vs 实机」的
   具体差异（元素 + 方位 + 程度）；
4. 实机形态与基准形态不一致时按全局规则 5 双重职责：形态限定的意图判 skip，
   但当前形态的结构异常照常检查报告。"""


def resolve_baseline(case: dict, orientation: str, case_dir: str):
    """解析 case.json 的 baseline_image 字段 → 本次判定的基准图描述（dict 或 None）。

    支持两种形态：
      "path/to/baseline.png"                     — 单基准（全形态共用）
      {"landscape": "a.png", "portrait": "b.png",
       "default": "c.png"}                       — 形态级基准（按实机 orientation 取，
                                                    无匹配键回退 default；都没有则不启用）
    基准文件缺失 → path=None 并在 desc 说明（不阻断判定，降级回纯阈值路径）。
    """
    b = case.get("baseline_image")
    if not b:
        return None
    declared = b if isinstance(b, str) else (b.get(orientation) or b.get("default"))
    if not declared:
        return None
    candidate = (declared if os.path.isabs(declared)
                 else os.path.normpath(os.path.join(case_dir, declared)))
    if not os.path.isfile(candidate):
        return {"path": None, "desc": f"（baseline_image 声明了 {declared} 但文件不存在——降级纯阈值判定）"}
    return {"path": candidate, "desc": os.path.basename(candidate)}


# 输出合规 lint：笼统话术黑名单（judge 后机械检查，命中标 audit_warning 而非否决——
# 供报告与人工复核定位"pass 不可审计"的判定，与 checkpoint_source_lint.py 同一思路）
_GENERIC_PATTERNS = [
    r"所有截图.{0,12}(正常|无问题|没有问题|无异常)",
    r"(均|都)?(无|未发现|没有)(任何)?(明显)?(问题|异常|遮挡|裁切)",
    r"已检查(所有|全部)",
    r"整体?(布局|页面|显示)?正常",
    r"布局(均|都)?(正常|无异常)",
]

# UX-H-03：仅向该规则的布局树增加近全屏图片分类提示，避免给其他规则加噪声。
_BOUNDS_RE = re.compile(r"\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]")
_BG_EXEMPT_EVIDENCE = (
    ("图片 bounds", re.compile(r"\[-?\d+\s*,\s*-?\d+\]\s*\[-?\d+\s*,\s*-?\d+\]")),
    ("屏占比", re.compile(r"\d+(?:\.\d+)?\s*%")),
    ("底层证据", re.compile(r"z\s*序|最底|底层|铺底")),
    ("无交互证据", re.compile(r"无交互|不可点|无 onClick|clickable.{0,6}(否|无|false)")),
    ("前景内容层", re.compile(r"前景|内容层|叠加.{0,8}(内容|信息|文字)|浮层")),
    ("非展示主体判定", re.compile(r"展示主体|去掉这?张?图|装饰|铺底|氛围")),
)
_BG_CONTENT_WORD = re.compile(r"封面|海报|轮播|banner|商品图|广告图|hero 主图|促销")
_BG_EXEMPTION_DENIAL = re.compile(
    r"(?:不|未|不能|不得|不可|不应|不再|不适用|无需)\s*(?:被)?豁免|"
    r"豁免.{0,8}(?:不成立|不适用|不得|不能|不可|不满足)"
)


def _bg_candidate_marker(bounds: str, screen_w: int, screen_h: int):
    """Mark near-full-screen images for explicit decorative/content classification."""
    match = _BOUNDS_RE.match(bounds or "")
    if not match or screen_w <= 0 or screen_h <= 0:
        return None
    x1, y1, x2, y2 = (int(value) for value in match.groups())
    width, height = x2 - x1, y2 - y1
    if width <= 0 or height <= 0:
        return None
    coverage = width * height / float(screen_w * screen_h)
    spans_screen = width >= screen_w * 0.9 and height >= screen_h * 0.9
    if coverage >= 0.8 or spans_screen:
        return (f"near_full_screen_image(coverage={coverage:.0%}); classify as decorative background "
                "only if all four exemption conditions are evidenced, otherwise treat as content image")
    return None


def _bg_exempt_ungrounded_hits(answer: dict) -> list:
    """Audit UX-H-03 pass answers that exempt a background without required evidence."""
    if answer.get("verdict") != "pass":
        return []
    texts = [str(answer.get("reason") or "")]
    for check in answer.get("checks") or []:
        if isinstance(check, dict):
            texts.extend((str(check.get("evidence") or ""), str(check.get("intent") or "")))
    for issue in answer.get("issues") or []:
        if isinstance(issue, dict):
            texts.append(str(issue.get("description") or ""))
    joined = "\n".join(text for text in texts if text)
    if "豁免" not in joined:
        return []

    hits = []
    sentences = re.split(r"[。；\n]", joined)
    claim_sentences = [sentence for sentence in sentences
                       if "豁免" in sentence and not _BG_EXEMPTION_DENIAL.search(sentence)]
    if not claim_sentences:
        return []  # 仅说明内容图不豁免时，不视为豁免主张
    for sentence in claim_sentences:
        content_match = _BG_CONTENT_WORD.search(sentence)
        if content_match:
            hits.append("exemption conflicts with explicit content-image classification")
            break
    # Conditions may be documented in adjacent check evidence without repeating “豁免”.
    missing = [name for name, pattern in _BG_EXEMPT_EVIDENCE if not pattern.search(joined)]
    if missing:
        hits.append("background exemption evidence missing: " + ", ".join(missing))
    return hits[:2]


# --------------------------------------------------------------------------
def parse_json_answer(text: str) -> dict:
    """从模型输出提取 JSON（容忍 markdown 包裹/前后杂文）。

    v2.2.4 起为模块级函数（原 LLMJudge 静态方法，逻辑逐字保留）：subagent 模式下
    用于 --ingest-answers 的容错兜底（回答文件应为纯 JSON；包裹/杂文时走本链）。
    战伤修复链（v2.2.59，EvalExercise run-20261008-152351 实证）：模型在
    evidence/screenshot 字段回显 Windows 反斜杠路径（如 "screenshots\\04_popup_open_1.jpeg"
    的 \\0/\\4 非法转义）→ Invalid \\escape。把不构成合法 JSON 转义的反斜杠加倍后
    重试；仅修复转义层，不动语义字段。
    改动本函数后必跑同目录回归测试：python test_llm_judge_parse.py
    """
    text = text.strip()
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError(f"输出中未找到 JSON: {text[:200]}")
    raw = m.group(0)
    try:
        return json.loads(raw)
    except json.JSONDecodeError as e:
        # 豁免仅限合法转义本身：\u 仅在后面恰跟 4 位 hex 时豁免——
        # "C:\users\..." 的 \u+sers 同属非法转义需加倍（否则修复后二次解析仍炸）。
        # 注意 u 不能进单字符豁免类，否则 \u+任意 都被豁免、4hex 分支永不生效
        if "escape" in str(e):
            repaired = re.sub(r'\\(?!["\\/bfnrt]|u[0-9a-fA-F]{4})', r"\\\\", raw)
            return json.loads(repaired)
        raise



def compact_layout_tree(tree_path: str, max_nodes: int = 400,
                        mark_background_candidates: bool = False) -> list:
    """布局树压缩：仅保留可见节点的 type/key/text/bounds/clickable/scrollable/font 摘要。"""
    with open(tree_path, encoding="utf-8") as f:
        root = json.load(f)
    out = []
    root_attrs = root.get("attributes", {}) if isinstance(root, dict) else {}
    root_bounds = _BOUNDS_RE.search(str(root_attrs.get("bounds") or ""))
    try:
        screen_w = int(root_bounds.group(3)) - int(root_bounds.group(1)) if root_bounds else 0
        screen_h = int(root_bounds.group(4)) - int(root_bounds.group(2)) if root_bounds else 0
    except (ValueError, IndexError):
        screen_w = screen_h = 0

    def walk(node):
        if len(out) >= max_nodes:
            return
        a = node.get("attributes", {})
        if a.get("visible", True) not in (False, "false", 0):
            rec = {k: a[k] for k in ("type", "key", "text", "bounds", "clickable", "scrollable")
                   if a.get(k) not in (None, "", False)}
            if mark_background_candidates and "image" in str(a.get("type") or "").lower():
                marker = _bg_candidate_marker(rec.get("bounds"), screen_w, screen_h)
                if marker:
                    rec["bg_candidate"] = marker
            if rec.get("type") or rec.get("text") or rec.get("key"):
                out.append(rec)
        for c in node.get("children", []):
            walk(c)

    walk(root)
    return out


def normalize_detection_items(detection, lib_items: list) -> list:
    """Resolve explicit library references or inline rules; reject invalid inputs."""
    if not isinstance(detection, list) or not detection:
        raise ValueError("detectionItems must be a non-empty array of objects with evidence_schema and evidence bindings")
    pairs = []
    for cfg in detection:
        if not isinstance(cfg, dict) or not isinstance(cfg.get("itemId"), str) or not cfg["itemId"].strip():
            raise ValueError("detectionItems requires objects with itemId and evidence_schema/evidence bindings")
        if "capture_tags" in cfg or "image_policy" in cfg:
            raise ValueError("Legacy capture_tags/image_policy are unsupported; use evidence role references")
        iid = cfg["itemId"]
        item = next((i for i in lib_items if i.get("id") == iid), None)
        if item is None:
            if not (cfg.get("checkpoints") or cfg.get("prompt")):
                raise ValueError("Unknown detection item without inline criteria: " + iid)
            item = {"id": iid, "name": cfg.get("name") or iid,
                    "checkpoints": cfg.get("checkpoints"), "expected": cfg.get("expected"),
                    "prompt": cfg.get("prompt"), "inline": True}
        pairs.append((item, cfg))
    return pairs


# ------------------------------------------------------------- 单位口径（v2.2.53）
# 判据侧 vp（鸿蒙逻辑单位：断点 600/840/1440、xlsx 判定标准/verificationPlan
# 的边距宽度值）vs 证据侧 px（布局树 bounds/截图/display_width）——两个单位系
# 在判定消息相交而此前无换算指令，LLM 直接比对差 density/160 倍（真机 3.0~3.5x）。
# 治理：组包时确定性换算附注 + 【单位口径】注入块；density 缺失显式降级不静默。
_RE_VP_VALUE = re.compile(r"(\d+(?:\.\d+)?)\s*vp")


def annotate_vp_px(text, density: int):
    """判据文本中的「N vp」换算为 px 附注：`8vp` → `8vp[≈24px@480dpi]`。

    确定性渲染（零 LLM 依赖），意图边界与编号不变——checks 可 diff 可回归
    语义保留。density 缺失（<=0：历史 captures 或读取失败）→ 原文返回不
    换算，由 unit_context_block 显式声明降级——禁止静默猜系数（device-matrix
    「不硬推 vp」红线）。无 vp 字样的文本零改动（UX-HEALTH 的 px 阈值等
    不受影响）。"""
    if not isinstance(text, str) or not density or density <= 0:
        return text

    def _sub(m):
        px = float(m.group(1)) * density / 160.0
        px_txt = f"{px:.0f}" if abs(px - round(px)) < 0.05 else f"{px:.1f}"
        return f"{m.group(0)}[≈{px_txt}px@density{density}]"

    return _RE_VP_VALUE.sub(_sub, text)


def _annotation_density(capture_records: list) -> int:
    """判据附注用的 density：取时间序首个带合法 density 的捕获记录。"""
    for c in capture_records:
        d = (c.get("device_state") or {}).get("density")
        if isinstance(d, (int, float)) and d > 0:
            return int(d)
    return 0


def unit_context_block(capture_records: list, annotation_density: int = 0) -> str:
    """构造【单位口径】注入块：本次判定输入的单位基线 + vp↔px 换算系数。

    density 来源 = captures device_state.density（hypium_lib v2.2.53 捕获时
    实测注入）。历史 captures 无此字段 → 显式声明 vp 判据未换算、不得直接
    与 px 证据比较——降级可见，不静默。"""
    dens = sorted({int((c.get("device_state") or {}).get("density"))
                   for c in capture_records
                   if isinstance((c.get("device_state") or {}).get("density"),
                                 (int, float))
                   and (c.get("device_state") or {}).get("density") > 0})
    lines = [
        "【单位口径】（判据 vp 与证据 px 分属两个单位系，按下列规则统一）",
        "- 证据全部为物理像素 px：布局树 bounds、截图尺寸、display_width/height。",
        "- 判据中带 vp 的数值为鸿蒙逻辑单位，已附注换算（如「8vp[≈24px@480dpi]」），"
        "比对一律用附注 px 值；无附注的 vp 值先按下方系数自行换算再比对。",
    ]
    if dens:
        for d in dens:
            lines.append(f"- 本机实测 density={d}：px = vp × {d}/160（1vp ≈ {d / 160:.2f}px）。")
        if len(dens) > 1:
            lines.append(f"- 多块屏/换屏并存（density {dens}）：判据附注统一取 "
                         f"{annotation_density or dens[0]}，跨屏证据按各自捕获的 density 换算。")
        lines.append("- 断点阈值 600/840/1440 为 vp 口径——换算为 px 后对照 display_width，"
                     "或按 px/(density/160) 折回 vp 比对。")
    else:
        lines.append("- 本次捕获无实测 density（历史数据或读取失败）：vp 判据未换算——"
                     "禁止根据机型、截图尺寸或经验猜测 density，禁止直接拿 vp 数值与 px 证据比较；优先使用无需换算的视觉/相对证据，若结论依赖该换算则返回 skip 并说明证据不足，evidence 需注明「vp/px 单位未换算」。")
    lines.append("- fp（字号点数）判据依赖系统字号缩放（未采集），不做自动换算，按相对大小/占比判。")
    return "\n".join(lines)


def render_inline_criteria(item: dict, density: int = 0) -> str:
    """内联检测项（ADAPT 用例级判据）的判据文本渲染。

    checkpoints 清单优先（主路径）：02 用例 test_steps 的 checkpoint 逐条透传，
    组包时确定性展开为编号意图清单——意图边界固定，checks 可 diff 可回归；
    无清单时退回整段 prompt + LLM 现场拆分指令（兼容旧 case.json）。
    v2.2.53：density>0 时 checkpoints/expected/prompt 的「N vp」附注 px
    换算（annotate_vp_px——防 vp 判据 vs px 证据的单位错配，零 LLM 依赖）。"""
    def ann(s):
        return annotate_vp_px(s, density)

    cps = item.get("checkpoints")
    if cps:
        lines = "\n".join(f"{i}. {ann(c)}" for i, c in enumerate(cps, 1))
        text = f"【检测意图清单】（逐条判定，每条输出一个 checks 元素）\n{lines}"
        expected = item.get("expected")
        if expected:
            text += f"\n\n【用例预期结果】\n{ann(expected)}"
        return text + "\n" + INTENT_LIST_DIRECTIVE
    return ann(item["prompt"]) + "\n" + INTENT_SPLIT_DIRECTIVE


def _h01_fabricated_margin(ans: dict, w: int) -> bool:
    """UX-H-01 fail 判定的留白数字自洽性检查（fabricated-geometry fail 侧，
    自老线 v2.2.86 移植——ux-judge 迁移 P1，供 audit_judgment 调用）。

    实证（run-20261012-125002 旧 run SET-001-FOLD-LAND）：fail 的
    reason/checks 自引 DOM「List bounds[44,321][2540,608]」算出留白 88px/
    3.4%，随即以「目视测量」凭空推翻为 1040px/40.2%（reason 报 1060px/
    41.0%）——fail 由自引容器 bounds 可证伪的数字支撑，即编造缺陷。

    口径（全部满足才报矛盾）：
    - reason+checks 的留白声称（「留白/空白」后 60 字内首个 px 或 % 数字，
      px 按屏宽折算为占比）取最大值 > 10%（证伪线沿用 v4.4 合计阈值口径——
      老线 v2.2.113 挂账：触发线未随 v4.17 分档阈值收紧调整，沿原口径移植；
      fail 必由超阈值数字支撑，取最大防 check 自算小数字混入稀释）；
    - 同文本自引的宽体容器 bounds（宽 ≥50% 屏宽）存在两侧留白 ≤ 10% 的
      ——自己的证据否决自己的结论。
    窄口径护栏：纯文本自洽性检查，不加载树做容器选定（卡片式布局的内容
    留白以卡片 bounds 为准；若判定同时自引全宽滚动容器又按卡片报留白，属
    证据引用混乱照样本警——audit 标警不否决、A6 单次重判保原判，误报代价
    有界，交人工复核可辨）。屏宽不可得（screen_w=0）不审计：无从证伪不当
    结论。"""
    text = str(ans.get("reason") or "")
    for c in ans.get("checks") or []:
        if isinstance(c, dict):
            text += "\n" + str(c.get("evidence") or "") + " " + str(c.get("intent") or "")
    claimed = 0.0
    for m in re.finditer(r"(?:留白|空白)[^。！？\n]{0,60}?([\d.]+)\s*(px|%|％)",
                         text):
        val = float(m.group(1))
        claimed = max(claimed, val * 100.0 / w
                      if m.group(2).lower().startswith("p") else val)
    if claimed <= 10.0:
        return False
    for m in _BOUNDS_RE.finditer(text):
        x1, x2 = int(m.group(1)), int(m.group(3))
        if x2 - x1 >= 0.5 * w and (x1 + (w - x2)) * 100.0 / w <= 10.0:
            return True
    return False


def audit_judgment(ans: dict, item_id: str = "", screen_w: int = 0) -> None:
    """输出合规 lint（判定后机械检查，标 audit_warning 不否决）：
    pass 且 reason 命中笼统话术黑名单、或 checks 审计链缺失 → 警告，供报告与人工复核。
    P1（自老线 v2.2.86 移植）：UX-H-01 fail 侧加 fabricated-geometry——留白
    声称 >10% 而自引宽体容器 bounds 算出的两侧留白 ≤10% 即编造缺陷（旧 run
    SET-001-FOLD-LAND 实证）。标警告且触发 A6 重判（needs_rejudge 对该警告
    旁路零数字规则——数字在场但与自引证据矛盾，零数字规则不适用）。
    v2.2.1：fail 侧加 unsubstantiated-fail——verdict=fail 而 checks 非空且
    无任何 fail 检查项（fail 结论无审计链支撑，run-20261023-182708
    HEALTH-38f5d2 UX-H-03 实证：两轮 checks 5/5 pass、reason 自认 pass
    而 verdict 字段均 fail）。同样标警+强制 A6 重判、不机械改判——终态由
    执行侧复核按 failure-review 处置（量化达标 → false_positive）。"""
    if ans.get("verdict") not in ("pass", "fail"):
        return
    warnings = []
    if not (ans.get("checks")):
        warnings.append("no-checks")
    if ans.get("verdict") == "pass":
        reason = ans.get("reason") or ""
        if any(re.search(p, reason) for p in _GENERIC_PATTERNS):
            warnings.append("generic-reason")
    # P1：UX-H-01 fail 侧编造几何——留白声称与自引宽体容器 bounds 矛盾
    # （窄口径纯文本自洽检查，判定学边界见 _h01_fabricated_margin docstring）
    if (item_id == "UX-H-01" and ans.get("verdict") == "fail" and screen_w > 0
            and _h01_fabricated_margin(ans, screen_w)):
        warnings.append("fabricated-geometry")
    # v2.2.1 不可审计 fail：verdict=fail 而 checks 非空且无任何 fail 检查项——
    # fail 无审计链支撑（输出契约违规，非页面缺陷）。标警+强制重判，不机械
    # 改判：终态由执行侧复核处置（量化达标 → false_positive，见 failure-review）。
    if (ans.get("verdict") == "fail" and (ans.get("checks"))
            and not any(isinstance(c, dict) and c.get("verdict") == "fail"
                        for c in ans["checks"])):
        warnings.append("unsubstantiated-fail")
    if warnings:
        ans["audit_warning"] = ",".join(warnings)


def aggregate_checks(ans: dict) -> None:
    """总体 verdict 校正：checks 中出现 fail 而声明总体非 fail 时升级为 fail（只升不降——
    漏报/假 pass 的代价远大于多报；skip 语义留给"整项不适用"，由 LLM reason 说明）。"""
    rank = {"pass": 0, "skip": 1, "fail": 2}
    verdicts = [c.get("verdict") for c in (ans.get("checks") or [])
                if isinstance(c, dict) and c.get("verdict") in rank]
    if verdicts and max(rank[v] for v in verdicts) == 2 and ans.get("verdict") != "fail":
        ans["verdict"] = "fail"
        ans["reason"] = ("checks 审计链含 fail 但总体被声明为 "
                         f"{ans.get('verdict')}，已按审计链校正：{ans.get('reason', '')}")


# --------------------------------------------------------------------------
# v2.2.24 判定调度三件（A3 确定性 skip / A2 断点续判 / A6 泛化重判）——纯函数，离线可测

# A3：前置确定性 skip 规则注册表（item id → 信号名）。只收「证据可机械确证」的规则：
# UX-H-04 键盘遮挡的前提是页面有输入能力，而布局树的输入节点有强指示（类型名或
# 非空 hint 占位）。**UX-H-05 不在此列**：弹窗指示词无法收敛（ContainerModal 是
# 原子化服务容器常驻噪声、DialogCall 等自定义弹窗无统一类型、171840 自发权限弹窗
# 反例——收紧会假 skip 虚增通过率，实证放弃，见文件头）。
DET_SKIP_RULES = {"UX-H-04": "no_text_input"}

# 输入类节点指示：a11y 树 type 词表 + 非空 hint（占位符是输入框特征，实测
# SearchField+「搜索关键词」）。判定树只扫 captures.json 引用的（_probe/_sig 探针
# 树不进判定输入）。
_INPUT_TYPE_TOKENS = ("textinput", "textfield", "searchfield", "richeditor",
                      "textarea", "editor")

# v2.2.25 审计⑤：Web 容器节点指示——树不展开 Web 内部输入框（a11y 已知常态），
# 零输入 token 不构成「页面无输入」证据，含此节点的树禁用确定性 skip。
_WEB_TYPE_TOKENS = ("web",)


EVIDENCE_SCHEMA_VERSION = "ux-judge.evidence/v1"


def resolve_explicit_evidence(case, pairs, captures):
    """Resolve role -> capture IDs; never infer a role from filenames or tags."""
    if case.get("evidence_schema") != EVIDENCE_SCHEMA_VERSION:
        raise ValueError("Explicit evidence requires evidence_schema: " + EVIDENCE_SCHEMA_VERSION)
    if not pairs:
        raise ValueError("Explicit evidence requires detectionItems")
    if not isinstance(captures, list) or not all(isinstance(c, dict) for c in captures):
        raise ValueError("captures.json must be an array of capture objects")
    points = case.get("capturePoints")
    if not isinstance(points, list) or not points:
        raise ValueError("capturePoints must be a non-empty array")
    point_ids = set()
    for point in points:
        key = point.get("id") if isinstance(point, dict) else None
        if not isinstance(key, str) or not key.strip() or key in point_ids:
            raise ValueError("Invalid or duplicate capturePoints.id: " + str(key))
        if not isinstance(point.get("description"), str) or not point["description"].strip():
            raise ValueError("capturePoints.description is required: " + key)
        point_ids.add(key)
    by_id = {}
    for capture in captures:
        key = capture.get("capture_id")
        if not isinstance(key, str) or key not in point_ids or key in by_id:
            raise ValueError("Undeclared, missing or duplicate captures.capture_id: " + str(key))
        by_id[key] = capture
    resolved, item_ids = [], set()
    for item, cfg in pairs:
        iid = item.get("id")
        if iid in item_ids:
            raise ValueError("Duplicate detection item: " + str(iid))
        item_ids.add(iid)
        if item.get("_missing"):
            raise ValueError("Unknown detection item: " + str(iid))
        binding = cfg.get("evidence")
        if not isinstance(binding, dict) or not binding:
            raise ValueError(f"{iid}: evidence role bindings are required")
        requirements = item.get("evidenceRequirements") or [
            {"role": "observations", "min": 1}]
        roles = {r["role"]: r for r in requirements}
        if set(binding) - set(roles):
            raise ValueError(f"{iid}: unknown evidence roles: {sorted(set(binding)-set(roles))}")
        selected = {}
        for role, requirement in roles.items():
            refs = binding.get(role)
            if (not isinstance(refs, list) or any(not isinstance(v, str) for v in refs)
                    or len(set(refs)) != len(refs) or len(refs) < requirement.get("min", 1)):
                raise ValueError(f"{iid}: role {role} requires at least {requirement.get('min', 1)} unique capture references")
            for ref in refs:
                if ref not in point_ids or ref not in by_id:
                    raise ValueError(f"{iid}: role {role} references missing capture {ref}")
                record = selected.setdefault(ref, dict(by_id[ref], evidence_roles=[]))
                record["evidence_roles"].append(role)
        if iid == "UX-H-02" and set(binding["before_scroll"]) & set(binding["after_scroll"]):
            raise ValueError(f"{iid}: before_scroll and after_scroll must use distinct captures")
        if iid == "UX-H-02":
            before_paths = {os.path.normcase(os.path.normpath(by_id[r].get("screenshot", "")))
                            for r in binding["before_scroll"]}
            after_paths = {os.path.normcase(os.path.normpath(by_id[r].get("screenshot", "")))
                           for r in binding["after_scroll"]}
            if before_paths & after_paths:
                raise ValueError(f"{iid}: before_scroll and after_scroll must use distinct screenshot files")
        configured = dict(cfg, _explicit_captures=list(selected.values()))
        resolved.append((item, configured))
    return resolved


def _select_captures(item: dict, capture_records: list) -> list:
    """Only resolved capture ID references may select judgment evidence."""
    if not item.get("_explicit_captures"):
        raise ValueError("Explicit evidence must be resolved before selecting captures")
    return list(item["_explicit_captures"])


def validate_capture_inputs(case_dir, pairs, captures):
    """Validate selected evidence before any model request; never turn bad mapping into skip."""
    problems = []
    for item, config in pairs:
        if item.get("_missing"):
            continue
        merged = dict(item)
        merged.update({k: v for k, v in config.items()
                       if k in ("_explicit_captures",) and v})
        selected = _select_captures(merged, captures)
        for capture in selected:
            for key in ("screenshot", "layout_tree"):
                value = capture.get(key)
                if key == "layout_tree" and not value:
                    continue  # Layout evidence is optional in the public input contract.
                if not isinstance(value, str) or not value or not os.path.isfile(os.path.join(case_dir, value)):
                    problems.append(f"{item['id']}: {capture.get('name')!r} missing {key}: {value!r}")
    if problems:
        raise ValueError("UX input validation failed before model call: " + "; ".join(problems))


def _walk_visible(tree_path: str):
    """逐节点 yield 原始树 attributes（visible 过滤与 compact_layout_tree 一致）。"""
    with open(tree_path, encoding="utf-8") as f:
        root = json.load(f)
    stack = [root]
    while stack:
        n = stack.pop()
        if not isinstance(n, dict):
            continue
        a = n.get("attributes", {}) or {}
        if a.get("visible", True) not in (False, "false", 0):
            yield a
        stack.extend(n.get("children", []))


def deterministic_skip(item: dict, case_dir: str, capture_records: list):
    """A3：前置确定性规则判 skip（零 LLM）——命中返回 skip answer，None = 继续走 LLM。

    规则（当前仅 UX-H-04 / no_text_input）：本项判定输入（captures 引用的全部布局树，
    选择逻辑与 judge_item 一致：_select_captures）中零输入类节点 →
    页面无输入能力，键盘遮挡检测不适用。护栏：树缺失/退化（总可见节点 <10）不触发
    ——a11y dump 失败不能当「无输入」证据（防假 skip 虚增通过率）；树含 Web 容器
    节点不触发（Web 内输入框不进 a11y 树，零 token 不是「无输入」证据，v2.2.25）。
    语料验证：9 run 30/30 与 LLM 实判一致（LLM 均判 skip「页面无输入框」）。"""
    rule = DET_SKIP_RULES.get(item.get("id"))
    if rule != "no_text_input" or not item.get("uses_layout_tree", True):
        return None
    recs = _select_captures(item, capture_records)
    tree_paths = [os.path.join(case_dir, c["layout_tree"])
                  for c in recs if c.get("layout_tree")]
    if not tree_paths:
        return None
    n_nodes, n_trees = 0, len(tree_paths)
    for tp in tree_paths:
        try:
            for a in _walk_visible(tp):
                n_nodes += 1
                t = str(a.get("type") or "").lower()
                if any(tok in t for tok in _WEB_TYPE_TOKENS):
                    return None  # Web 容器：内部输入框不进树，零 token ≠ 无输入
                if (any(tok in t for tok in _INPUT_TYPE_TOKENS)
                        or str(a.get("hint") or "").strip()):
                    return None  # 发现输入能力 → 不 skip，照常送 LLM
        except (json.JSONDecodeError, OSError):
            return None  # 树不可读 = 证据不足，不判「无输入」
    if n_nodes < 10:
        return None  # 退化树（dump 失败/空页）不构成「无输入」证据
    return {"item_id": item["id"], "item_name": item.get("name"), "verdict": "skip",
            "reason": f"确定性前置规则：{n_trees} 棵布局树共 {n_nodes} 可见节点均无输入类"
                      "节点（TextInput/TextField/SearchField/RichEditor/TextArea 或非空"
                      " hint）——页面无输入能力，键盘遮挡检测不适用（零 LLM）",
            "issues": [], "checks": [], "confidence": 0.95,
            "deterministic": True, "model": None,
            "screenshots_used": []}


def load_valid_judgment(jf: str, captures_file: str = None):
    """A2 断点续判：judgments/<item>.json 存在且 verdict 合法 → 复用。

    合法 = verdict ∈ {pass,fail,skip} 且非中断标记（interrupted=True 是调用失败
    的 fail 占位——重跑必须重判，不能把网络错误当判定结论续传）。
    v2.2.25 审计①输入指纹：判定文件必须晚于 captures.json 定稿（mtime）——
    captures 更新 = 证据已被重执行替换，旧判定对着新截图判旧结论，作废重判。
    --run-dir 重放不重执行（captures 旧于判定）不受影响；captures.json 不存在
    （blocked/gated 无捕获）时跳过指纹校验。"""
    if not os.path.isfile(jf):
        return None
    try:
        with open(jf, encoding="utf-8") as f:
            prior = json.load(f)
    except (json.JSONDecodeError, OSError):
        return None
    if prior.get("verdict") not in ("pass", "fail", "skip") or prior.get("interrupted"):
        return None
    if captures_file and os.path.isfile(captures_file):
        try:
            if os.path.getmtime(jf) < os.path.getmtime(captures_file):
                return None  # 判定早于捕获物定稿：证据已换代，作废
        except OSError:
            return None
    return prior


def audit_capture_references(answer: dict, captures: list) -> None:
    """只校验结构化引用；不从自由文本或文件名模式猜测引用。"""
    allowed = {key: {str(c[key]) for c in captures if c.get(key)}
               for key in ("capture_id", "screenshot", "layout_tree")}
    invalid = []
    for section in ("checks", "issues"):
        for row in answer.get(section) or []:
            if not isinstance(row, dict):
                continue
            for key in ("capture_id", "screenshot", "layout_tree"):
                value = row.get(key)
                if value and str(value) not in allowed[key]:
                    invalid.append({"section": section, "field": key, "value": value})
            refs = {key: str(row[key]) for key in allowed if row.get(key)}
            if len(refs) > 1 and all(value in allowed[key] for key, value in refs.items()):
                if not any(all(str(c.get(key, "")) == value for key, value in refs.items())
                           for c in captures):
                    invalid.append({"section": section, "field": "capture_pair",
                                    "value": refs})
    if invalid:
        warnings = list(filter(None, (answer.get("audit_warning") or "").split(",")))
        if "invalid_capture_reference" not in warnings:
            warnings.append("invalid_capture_reference")
        answer["audit_warning"] = ",".join(warnings)
        answer["invalid_capture_references"] = invalid


def needs_rejudge(ans: dict) -> bool:
    """A6 泛化触发：verdict ∈ pass/fail 且 audit_warning 命中且 reason 零数字。

    三重确认防重判风暴：字面 <50 字触发实测 80%（135 判定 108 触发，中文 reason
    30-45 字含数值即达质量线）；audit 单独 37%；audit+零数字 23%（32/135，样本
    全为「布局正常/无异常」真泛化）——量化数值在场即视为证据达标（regex 黑名单
    对含数值 reason 的命中属误伤，不触发）。"""
    if ans.get("verdict") not in ("pass", "fail"):
        return False
    if not ans.get("audit_warning"):
        return False
    if {"bg_exempt_ungrounded", "invalid_capture_reference",
        "fabricated-geometry", "unsubstantiated-fail"}.intersection(
            (ans.get("audit_warning") or "").split(",")):
        return True  # UX-H-03 背景豁免 / UX-H-01 编造几何 / 不可审计 fail：数字在场也必须复核
    return not re.search(r"\d", str(ans.get("reason") or ""))


REJUDGE_DIRECTIVE = """
【引用要求】checks/issues 的 capture_id、screenshot、layout_tree 只能引用本检测项实际提供的证据，且同一条引用的字段必须属于同一个采集点；纠正不存在或属于其他检测项的引用，不得编造。
【证据补强要求】（本次为重判：上一次结论的 reason 缺乏可审计的具体证据——泛化
描述、无量化数值）。重新判定时 reason 必须引用具体元素名+位置+数值（如控件
bounds/宽度像素/百分比/字号 px），checks 每条 evidence 落到具体对象；禁止
「整体正常」「无明显问题」类笼统结论。"""


# --------------------------------------------------------------------------
# v2.2.4 subagent 判定（方案甲，裁决 2026-10-27）：模型调用层退役，判定模型 =
# 宿主平台当前模型。脚本保留全部确定性保障：prompt 组装、确定性预判、续判过滤、
# 审计链校验、judgments/result 落盘、03 刷新；subagent 责任面最薄——读清单、
# 看图、按契约答题。三步：--emit-jobs → subagent 写 subagent-answers.json →
# --ingest-answers。

JOBS_SCHEMA_VERSION = "ux-judge.jobs/v1"
ANSWERS_SCHEMA_VERSION = "ux-judge.answers/v1"
JOBS_FILE_NAME = "judgment-jobs.json"
ANSWERS_FILE_NAME = "subagent-answers.json"

# UX-H-03 重判补强（A6 条件附加：prior 判定带 bg_exempt_ungrounded /
# invalid_capture_reference 警告时拼入重判指令——语义与 v2.2.24 API 模式一致）
UXH03_REJUDGE_ADDENDUM = (
    "\n【UX-H-03 背景豁免复核】重新检查背景豁免是否满足近全屏、最底层、无交互、"
    "非展示主体四项条件；封面、海报、轮播 banner、商品图、广告图、带价格或标题的"
    "展示图、hero 主图不得豁免。若仍判 pass，checks 必须逐项给出 bounds/屏占比、"
    "底层、交互、前景层与非展示主体证据；证据不足不得豁免。")


def _write_json_atomic(path: str, payload) -> None:
    """原子写（tmp + os.replace）：作业/汇总落盘防读到半截 JSON（v2.2.26 同源）。"""
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def _load_case_context(case_dir: str):
    """读 case.json + captures.json + 既有 result.json 执行结果保留（双写兼容）。

    result.json 双写兼容（v2.2.24 起语义不变）：执行侧先落 hypium 执行结果
    （{"id","result","asserts"}），判定侧覆盖为 summary 时把执行结果保留进
    exec_result（审计链不断）。"""
    case_file = os.path.join(case_dir, "case.json")
    captures_path = os.path.join(case_dir, "captures.json")
    if not os.path.isdir(case_dir):
        raise FileNotFoundError(f"--case-dir 目录不存在：{case_dir}")
    if not os.path.isfile(captures_path):
        raise FileNotFoundError(f"case 目录缺少 captures.json：{captures_path}")
    case = {}
    if os.path.isfile(case_file):
        with open(case_file, encoding="utf-8") as f:
            case = json.load(f)
    with open(captures_path, encoding="utf-8") as f:
        captures = json.load(f)
    exec_result = None
    rf = os.path.join(case_dir, "result.json")
    if os.path.isfile(rf):
        try:
            with open(rf, encoding="utf-8") as f:
                prev = json.load(f)
            exec_result = prev.get("exec_result")
            if "total" not in prev:  # 非 summary 格式 → 执行侧产物
                exec_result = prev
        except (json.JSONDecodeError, OSError):
            pass
    return case, captures, exec_result


def _prejudged_missing(item: dict) -> dict:
    """配置缺失显性化（语义同 v2.2.24 judge_case _missing 分支）：fail 计入
    failed——skip 会进通过率，「零判定」不能伪装成「判定通过」。"""
    return {"item_id": item["id"], "item_name": item.get("name"), "verdict": "fail",
            "reason": item.get("_missing_reason") or (
                "检测项配置缺失：detectionItems 引用了 prompt 库中不存在"
                "且未内联 prompt 的 itemId（检查阶段2生成或 ux_judge_prompts.json）"),
            "checks": [], "issues": [], "model": "subagent"}


def _assemble_item_job(case_dir: str, item: dict, capture_records: list,
                       extra_context: str = "", baseline: dict = None,
                       rejudge_directive: str = "") -> dict:
    """组包单项判定作业（零模型）：prompt 文本 + 图片引用清单 + 压缩布局树文本。

    输出与 API 模式（≤2.2.3）单请求消息同构：prompt = 原 user_parts[0] 文本
    逐字保留（检测项/判据/vp-px 换算/单位口径/截图清单/用例上下文）；图片只给
    相对路径与语义（subagent 自带多模读取，不再 base64 编码）；布局树文本 =
    原压缩+标记产物（UX-H-03 bg_candidate 标记保留）。无可用截图捕获记录时
    返回 prejudged skip（零作业，语义同 API 模式）。"""
    recs = _select_captures(item, capture_records)
    if not recs:
        return {"prejudged": {"item_id": item["id"], "item_name": item.get("name"),
                              "verdict": "skip", "reason": "无可用截图捕获记录",
                              "issues": [], "confidence": 1.0, "model": "subagent"}}
    imgs = [c for c in recs if c.get("screenshot")]
    # 截图清单带 purpose 语义说明：判定者据此理解每张图在场景中的位置
    # （如 02_keyboard_before 是键盘弹出前基线）——多图对比判定的前提
    shot_list_txt = "\n".join(
        f"- {c['screenshot']}（{c.get('name','')}，形态 {c.get('form','')}）"
        + (f" — {c['purpose']}" if c.get("purpose") else "")
        + (f" [capture_id={c.get('capture_id')}; roles={','.join(c['evidence_roles'])}]" if c.get("evidence_roles") else "")
        for c in imgs)
    baseline_txt = ""
    if baseline:
        if baseline.get("path"):
            baseline_txt = (f"\n【设计基准图】baseline-1 张（{baseline['desc']}）——"
                            f"对照判定，见下方对照判定方法。\n")
        else:
            baseline_txt = f"\n【设计基准图】{baseline['desc']}\n"
    # v2.2.53 单位口径：判据「N vp」确定性换算附注 + 【单位口径】注入块。
    # density 取 captures device_state 实测；缺失（历史 run）→ 不换算 +
    # 显式声明未换算，禁止静默猜系数。
    density = _annotation_density(recs)
    unit_txt = unit_context_block(recs, density)
    prompt_text = (f"【检测项】{item.get('name')}（{item['id']}）\n\n"
                   f"【检测标准与判定方法】\n"
                   + (render_inline_criteria(item, density) if item.get("inline")
                      else annotate_vp_px(item["prompt"], density))
                   + (BASELINE_COMPARE_DIRECTIVE if baseline and baseline.get("path") else "")
                   + (rejudge_directive + "\n" if rejudge_directive else "")
                   + f"\n{baseline_txt}\n"
                   f"【设备形态】{imgs[0].get('device_state', {})}\n\n"
                   f"{unit_txt}\n\n"
                   f"【截图清单】（共{len(imgs)}张实机截图，按时间顺序；另有设计基准图 1 张在最前）\n{shot_list_txt}\n"
                   + (extra_context + "\n" if extra_context else ""))
    images = []
    if baseline and baseline.get("path"):
        images.append({"path": os.path.relpath(baseline["path"], case_dir),
                       "role": "baseline", "desc": baseline["desc"]})
    for c in imgs:
        images.append({"path": c["screenshot"], "role": "screenshot",
                       "capture_id": c.get("capture_id"), "name": c.get("name"),
                       "form": c.get("form"), "purpose": c.get("purpose"),
                       "evidence_roles": c.get("evidence_roles") or []})
    layout_tree_text = None
    if item.get("uses_layout_tree", True):
        blobs = []
        for capture in recs:
            tree = capture.get("layout_tree")
            if not tree:
                continue
            nodes = compact_layout_tree(
                os.path.join(case_dir, tree),
                mark_background_candidates=(item.get("id") == "UX-H-03"))
            identity = capture.get("capture_id", capture.get("name", ""))
            roles = ",".join(capture.get("evidence_roles", []))
            blobs.append(f"—— capture_id={identity}; roles={roles} ——\n"
                         + json.dumps(nodes, ensure_ascii=False))
            if any(node.get("bg_candidate") for node in nodes):
                blobs[-1] += ("\n近全屏 Image 已标记 bg_candidate：必须结合四项证据明确分类为装饰性铺底图或内容图；"
                              "不能仅凭视觉像背景豁免。")
        if blobs:
            layout_tree_text = ("【布局树（DOM，已压缩，仅可见节点；逐采集点对应）】\n"
                                + "\n".join(blobs))
    return {"prejudged": None,
            "item_id": item["id"], "item_name": item.get("name"),
            "rejudge": bool(rejudge_directive),
            "prompt": prompt_text, "images": images,
            "layout_tree_text": layout_tree_text}


def _env_block_summary(case_dir, case, exec_result, env_reasons) -> dict:
    """E3/A9 证据受阻 summary（语义同 v2.2.24 judge_case env_block 分支）：
    全项 blocked、零判定调用、不进通过率分母（execution_status=env_mismatch）。"""
    kind = env_reasons[0][0]
    detail = "; ".join(f"[{k}] {r}" for k, r in env_reasons)
    return {
        "case_dir": case_dir,
        "execution_status": "env_mismatch",
        "total": 1, "passed": 0, "failed": 0, "skipped": 0, "blocked": 1,
        "audit_warnings": 0, "success": False,
        "env_block": {"kind": kind, "reason": detail},
        **({"exec_result": exec_result} if exec_result else {}),
        "tokens": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
        "method": "subagent",
        "results": [{
            "item_id": "__env_block__",
            "item_name": "环境受阻（blocked·不进分母）",
            "verdict": "blocked", "blocked_kind": kind,
            "reason": detail,
            "advice": BLOCK_ADVICE.get(kind, "证据不可判——重跑补采"),
            "issues": [], "checks": [], "model": "subagent",
        }],
    }


def emit_case_jobs(case_dir: str, prompts_file: str = DEFAULT_PROMPTS_FILE,
                   only_items: list = None, resume: bool = True,
                   det_skip: bool = True) -> dict:
    """组装判定作业清单（零模型）→ judgment-jobs.json。

    确定性保障（全部留在脚本，subagent 责任面最薄）：
    - prompt 组装：与 API 模式逐字同构（含 vp-px 换算/基准对照/重判指令）
    - A3 确定性预判：UX-H-04 det-skip、配置缺失 fail、无截图 skip → prejudged
    - A2 断点续判：judgments 合法且晚于 captures 定稿 → resumable（不发作业）
    - E3/A9 环境受阻：直接写 blocked result.json（零判定作业）
    零作业项（全部预判/续判）时同步落盘最终 result.json——上层直接接入即可。"""
    items = load_prompt_library(prompts_file)
    case, captures, exec_result = _load_case_context(case_dir)
    detection = case.get("detectionItems") or []
    pairs = normalize_detection_items(detection, items) if detection else []
    pairs = resolve_explicit_evidence(case, pairs, captures)
    case_id = case.get("caseId") or os.path.basename(os.path.normpath(case_dir))
    jobs = {
        "schema_version": JOBS_SCHEMA_VERSION,
        "case_id": case_id,
        "case_dir": os.path.abspath(case_dir),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "method": "subagent",
        "system_prompt": SYSTEM_PROMPT,
        "answer_contract": {
            "answers_file": ANSWERS_FILE_NAME,
            "schema_version": ANSWERS_SCHEMA_VERSION,
            "item_shape": {
                "item_id": "作业项 item_id 原样回填",
                "verdict": "pass|fail|skip",
                "reason": "总体结论；pass/fail 必须含量化证据（元素名+位置+数值）",
                "checks": [{"intent": "意图复述", "verdict": "pass|fail|skip",
                            "evidence": "具体证据（元素名+位置+数值，注明依据哪张截图）"}],
                "issues": [{"type": "", "location": "", "description": "",
                            "screenshot": ""}],
            },
            "rules": [
                "总体 verdict = checks 中最差者（fail > skip > pass）",
                "skip 必须在 evidence/reason 说明不可判定的原因（如该形态未捕获截图）",
                "只依据作业清单引用的截图与布局树判定；不引用清单外文件，不臆造证据",
                "checks/issues 引用的 capture_id/screenshot/layout_tree 只能是本项清单提供的证据，同一条引用的字段必须属于同一采集点",
                "results 逐项输出，item_id 与作业清单 items 完全一致，不增不漏",
            ],
        },
        "items": [], "prejudged": [], "resumable": [], "env_block": None,
    }

    env_reasons = _env_block_reasons(case, captures)
    if env_reasons:
        jobs["env_block"] = {"kind": env_reasons[0][0],
                             "reason": "; ".join(f"[{k}] {r}" for k, r in env_reasons)}
        _write_json_atomic(os.path.join(case_dir, JOBS_FILE_NAME), jobs)
        write_case_result(case_dir, case,
                          _env_block_summary(case_dir, case, exec_result, env_reasons))
        return jobs

    all_pairs = list(pairs)
    if only_items:  # --items 过滤作业集（语义同 v2.2.24：过滤 detectionItems 而非 prompt 库）
        pairs = [p for p in pairs if p[0].get("id") in only_items]
        if not pairs:
            available = "、".join(sorted({p[0].get("id") for p in all_pairs
                                          if p[0].get("id")})) or "无"
            raise ValueError(f"--items 未命中任何检测项（传入：{'、'.join(only_items)}；"
                             f"可用：{available}）")
    validate_capture_inputs(case_dir, pairs, captures)
    captures_path = os.path.join(case_dir, "captures.json")
    case_file = os.path.join(case_dir, "case.json")
    evidence_mtime = max(os.path.getmtime(captures_path), os.path.getmtime(case_file))
    # 用例上下文（v3.2）：判定 prompt 带 title/页面——judgment 可追溯到用例
    _page = case.get("page")
    _page_name = case.get("pageName") or (_page if isinstance(_page, str)
                                          else (_page or {}).get("name", ""))
    case_ctx = f"【用例上下文】{case.get('title', '')}（页面：{_page_name or '—'}）"
    # 设计基准（v2.2.14）：按首捕获实机 orientation 解析形态级基准
    _first_orient = (captures[0].get("device_state", {}).get("orientation")
                     if captures else "") or ""
    baseline = resolve_baseline(case, _first_orient, case_dir)
    judgments_dir = os.path.join(case_dir, "judgments")
    os.makedirs(judgments_dir, exist_ok=True)
    rejudge_directive = REJUDGE_DIRECTIVE if not resume else ""

    for item, det_cfg in pairs:
        if item.get("_missing"):
            jobs["prejudged"].append(_prejudged_missing(item))
            continue
        merged = dict(item)
        merged.update({k: v for k, v in det_cfg.items()
                       if k in ("prompt", "checkpoints", "expected", "_explicit_captures") and v})
        jf = os.path.join(judgments_dir, f"{item['id']}.json")
        # A2 断点续判（v2.2.24 语义不变）：已落盘合法判定复用，零作业。
        # 合法 = pass/fail/skip 且非中断标记且晚于 captures.json 定稿（输入指纹）。
        if resume:
            prior = load_valid_judgment(jf, captures_path)
            if prior is not None and os.path.getmtime(jf) >= evidence_mtime:
                jobs["resumable"].append(item["id"])
                continue
        # A3 前置确定性 skip（v2.2.24 语义不变）：UX-H-04 布局树零输入节点 → skip
        if det_skip:
            det = deterministic_skip(merged, case_dir, captures)
            if det is not None:
                jobs["prejudged"].append(det)
                continue
        extra = case_ctx
        if det_cfg.get("note"):
            extra += "\n【用例附加上下文】" + det_cfg["note"]
        directive = rejudge_directive
        if directive and item.get("id") == "UX-H-03" and os.path.isfile(jf):
            # A6 条件补强（语义同 API 模式）：prior 带豁免类警告 → 重判作业附加四项复核
            try:
                with open(jf, encoding="utf-8") as f:
                    prior = json.load(f)
                if {"bg_exempt_ungrounded", "invalid_capture_reference"}.intersection(
                        (prior.get("audit_warning") or "").split(",")):
                    directive += UXH03_REJUDGE_ADDENDUM
            except (json.JSONDecodeError, OSError):
                pass
        job = _assemble_item_job(case_dir, merged, captures, extra_context=extra,
                                 baseline=baseline, rejudge_directive=directive)
        pre = job.pop("prejudged")
        if pre is not None:
            jobs["prejudged"].append(pre)
        else:
            jobs["items"].append(job)

    _write_json_atomic(os.path.join(case_dir, JOBS_FILE_NAME), jobs)
    if not jobs["items"]:
        # 零 subagent 作业（全部预判/续判）：直接落盘最终 result（语义同 API 模式
        # 全续判重跑——重跑历史 run 只补缺失项）；上层直接 ux_result_import 接入
        _merge_and_publish(case_dir, case, captures, pairs, jobs, {}, exec_result)
    return jobs


def _postprocess_answer(ans: dict, item: dict, merged: dict, captures: list) -> dict:
    """回答后处理（审计链与 API 模式同构——质量闸全部留在脚本）。

    处理顺序与 v2.2.24 judge_item 落盘前逐项一致：规范化 issues/checks →
    aggregate_checks（checks 含 fail 总体只升不降）→ UX-H-01 屏宽 →
    audit_judgment → audit_capture_references → UX-H-03 豁免审计。"""
    ans.setdefault("verdict", "fail")
    for k in ("issues", "checks"):
        v = ans.get(k)
        ans[k] = [x for x in v if isinstance(x, dict)] if isinstance(v, list) else []
    aggregate_checks(ans)
    _screen_w = 0
    if item["id"] == "UX-H-01":
        for _c in _select_captures(merged, captures):
            _sw = ((_c.get("device_state") or {}).get("display_width") or 0)
            if isinstance(_sw, (int, float)) and _sw > 0:
                _screen_w = int(_sw)
                break
    audit_judgment(ans, item_id=item["id"], screen_w=_screen_w)
    audit_capture_references(ans, _select_captures(merged, captures))
    if item.get("id") == "UX-H-03":
        background_hits = _bg_exempt_ungrounded_hits(ans)
        if background_hits:
            warnings = [value for value in (ans.get("audit_warning") or "").split(",") if value]
            if "bg_exempt_ungrounded" not in warnings:
                warnings.append("bg_exempt_ungrounded")
            ans["audit_warning"] = ",".join(warnings)
            ans["bg_exempt_ungrounded"] = background_hits
    ans["item_id"] = item["id"]
    ans["item_name"] = item.get("name")
    ans["model"] = "subagent"
    ans["method"] = "subagent"
    ans["tokens"] = {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}
    ans["screenshots_used"] = [c["screenshot"] for c in _select_captures(merged, captures)
                               if c.get("screenshot")]
    return ans


def _merge_and_publish(case_dir, case, captures, pairs, jobs, answers_map, exec_result) -> dict:
    """回答 + 预判 + 续判合并 → judgments 落盘 + result.json（emit 零作业与
    ingest 共用的发布层）。

    A6 重判语义（v2.2.24）：作业带 rejudge 标记且 prior 在场——verdict 同向且
    不再泛化 → 采纳（rejudged）；翻转 → 保原判标 rejudge_conflict（单次重判
    采样噪声不否决原判定，人工复核）。"""
    judgments_dir = os.path.join(case_dir, "judgments")
    os.makedirs(judgments_dir, exist_ok=True)
    captures_path = os.path.join(case_dir, "captures.json")
    pair_map = {p[0]["id"]: p for p in pairs}
    results = {}
    for job in jobs.get("items") or []:
        item, det_cfg = pair_map[job["item_id"]]
        merged = dict(item)
        merged.update({k: v for k, v in det_cfg.items()
                       if k in ("prompt", "checkpoints", "expected", "_explicit_captures") and v})
        ans = _postprocess_answer(dict(answers_map[job["item_id"]]), item, merged, captures)
        jf = os.path.join(judgments_dir, f"{item['id']}.json")
        if job.get("rejudge"):
            prior = load_valid_judgment(jf, captures_path)
            if (prior is not None and prior.get("verdict") != ans.get("verdict")
                    and prior.get("audit_warning")):
                # A6 语义（audit 触发的重判）：verdict 翻转 → 保原判标冲突——
                # 单次重判采样噪声不否决原判定，人工复核裁决。
                # 无 audit 警告的强制重判（prompt 库/标准更新）直接采纳新判。
                prior["rejudge_conflict"] = (f"orig={prior.get('verdict')} "
                                             f"rejudge={ans.get('verdict')}")
                ans = prior
            elif prior is not None:
                ans["rejudged"] = True
        with open(jf, "w", encoding="utf-8") as f:
            json.dump(ans, f, ensure_ascii=False, indent=2)
        results[item["id"]] = ans
    for pre in jobs.get("prejudged") or []:
        results.setdefault(pre["item_id"], pre)
        with open(os.path.join(judgments_dir, f"{pre['item_id']}.json"), "w",
                  encoding="utf-8") as f:
            json.dump(pre, f, ensure_ascii=False, indent=2)
    # 续判与 --items 部分重判：并入当前证据下的既有判定（不含本批已答/预判项）
    case_file = os.path.join(case_dir, "case.json")
    evidence_mtime = max(os.path.getmtime(captures_path), os.path.getmtime(case_file))
    for item_id, (item, _cfg) in pair_map.items():
        if item_id in results:
            continue
        jf = os.path.join(judgments_dir, f"{item_id}.json")
        prior = load_valid_judgment(jf, captures_path)
        if prior is None or os.path.getmtime(jf) < evidence_mtime:
            continue
        if item_id in (jobs.get("resumable") or []):
            prior["resumed"] = True
            with open(jf, "w", encoding="utf-8") as f:
                json.dump(prior, f, ensure_ascii=False, indent=2)
        results[item_id] = prior
    ordered = [results[item["id"]] for item, _ in pairs if item["id"] in results]
    passed = sum(1 for r in ordered if r["verdict"] == "pass")
    summary = {
        "case_dir": case_dir,
        "execution_status": "executed",  # E4（v2.2.23）：与 verdict 解耦的执行口径
        "total": len(ordered),
        "passed": passed,
        "failed": sum(1 for r in ordered if r["verdict"] == "fail" and not r.get("interrupted")),
        "skipped": sum(1 for r in ordered if r["verdict"] == "skip"),
        "blocked": 0,
        # subagent 模式：infra 失败 = 不 ingest（result.json 缺席即待判定），
        # 中断占位 fail 不再产生——interrupted 恒 0，语义由「缺席」承接
        "interrupted": 0,
        "audit_warnings": sum(1 for r in ordered if r.get("audit_warning")),
        "resumed": sum(1 for r in ordered if r.get("resumed")),          # A2 断点续判项
        "det_skipped": sum(1 for r in ordered if r.get("deterministic")),  # A3 确定性 skip 项
        "rejudged": sum(1 for r in ordered if r.get("rejudged")),        # A6 重判采纳项
        # A6 泛化重判（subagent 模式不自动重判）：上层按 --items <id> --rejudge 重发
        "needs_rejudge": [r["item_id"] for r in ordered if needs_rejudge(r)],
        "success": all(r["verdict"] in ("pass", "skip") and not r.get("interrupted")
                       for r in ordered),
        **({"exec_result": exec_result} if exec_result else {}),
        # 裁决 5（2026-10-27）：subagent 真实用量不回流本脚本——固定 0 + method 标记
        "tokens": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
        "method": "subagent",
        "results": ordered,
    }
    summary = write_case_result(case_dir, case, summary)
    # 边执行边判定：run 布局（<run>/cases/<case>）时立即刷新 run 级 03
    if os.path.basename(os.path.normpath(os.path.dirname(case_dir))) == "cases":
        run_dir = os.path.normpath(os.path.dirname(os.path.dirname(case_dir)))
        collect_run_report(run_dir, "subagent")
    return summary


def ingest_case_answers(case_dir: str, prompts_file: str = DEFAULT_PROMPTS_FILE,
                        answers_path: str = None) -> dict:
    """校验 subagent 回答并落盘（零模型）：judgments/ + result.json + 03 刷新。

    校验面：回答 schema/身份一致、作业全覆盖（缺答/多答即拒）、verdict 合法、
    作业未被证据变更作废（jobs 早于 captures → 拒绝）；审计链在落盘前机械执行
    （质量闸不转移给模型）。"""
    jobs_path = os.path.join(case_dir, JOBS_FILE_NAME)
    if not os.path.isfile(jobs_path):
        raise FileNotFoundError(f"未找到 {JOBS_FILE_NAME}——先运行 --emit-jobs 组装作业")
    with open(jobs_path, encoding="utf-8") as f:
        jobs = json.load(f)
    answers_path = answers_path or os.path.join(case_dir, ANSWERS_FILE_NAME)
    job_ids = [j["item_id"] for j in jobs.get("items") or []]
    if jobs.get("env_block"):
        # 证据环境受阻：emit 已写出 blocked result——幂等重写后返回
        case, _captures, exec_result = _load_case_context(case_dir)
        reasons = [(jobs["env_block"]["kind"], jobs["env_block"]["reason"])]
        return write_case_result(case_dir, case,
                                 _env_block_summary(case_dir, case, exec_result, reasons))
    # 输入指纹（v2.2.25 审计①同源）：组包后证据被替换 → 作业整体作废
    captures_path = os.path.join(case_dir, "captures.json")
    if os.path.isfile(captures_path) and os.path.getmtime(jobs_path) < os.path.getmtime(captures_path):
        raise ValueError("judgment-jobs.json 早于 captures.json——组包后证据已被替换，"
                         "重新 --emit-jobs")
    answers = None
    if job_ids:
        if not os.path.isfile(answers_path):
            raise FileNotFoundError(f"未找到 subagent 回答文件：{answers_path}")
        with open(answers_path, encoding="utf-8") as f:
            raw = f.read()
        try:
            answers = json.loads(raw)
        except json.JSONDecodeError:
            answers = parse_json_answer(raw)  # 容忍 markdown 包裹/前后杂文（战伤链同源）
    if answers is not None:
        if not isinstance(answers, dict) or not isinstance(answers.get("results"), list):
            raise ValueError("subagent 回答必须是含 results 数组的 JSON 对象"
                             "（见 judgment-jobs.json 的 answer_contract）")
        if answers.get("schema_version") != ANSWERS_SCHEMA_VERSION:
            raise ValueError(f"subagent 回答 schema_version 须为 {ANSWERS_SCHEMA_VERSION}"
                             f"（当前：{answers.get('schema_version')}）")
        if answers.get("case_id") != jobs.get("case_id"):
            raise ValueError(f"subagent 回答 case_id 与作业不一致（回答：{answers.get('case_id')}；"
                             f"作业：{jobs.get('case_id')}）——判错用例，重新派发")
    answers_map = {}
    for row in (answers or {}).get("results") or []:
        if not isinstance(row, dict) or not row.get("item_id"):
            raise ValueError("回答 results 元素必须是含 item_id 的对象")
        if row["item_id"] in answers_map:
            raise ValueError(f"item_id 重复回答：{row['item_id']}")
        if row.get("verdict") not in ("pass", "fail", "skip"):
            raise ValueError(f"{row['item_id']}：verdict 非法（{row.get('verdict')}，"
                             "须为 pass/fail/skip）")
        answers_map[row["item_id"]] = row
    missing = [i for i in job_ids if i not in answers_map]
    unknown = [i for i in answers_map if i not in job_ids]
    if missing or unknown:
        raise ValueError(f"作业覆盖不一致——缺答：{missing or '无'}；多余：{unknown or '无'}"
                         "（回答只针对 judgment-jobs.json 的 items）")

    items = load_prompt_library(prompts_file)
    case, captures, exec_result = _load_case_context(case_dir)
    detection = case.get("detectionItems") or []
    if not detection:
        raise ValueError("case.json 缺少 detectionItems")
    pairs = normalize_detection_items(detection, items)
    pairs = resolve_explicit_evidence(case, pairs, captures)
    lost = [i for i in job_ids if i not in {p[0]["id"] for p in pairs}]
    if lost:
        raise ValueError(f"作业项已不在当前 case.json detectionItems 中（{lost}）——"
                         "证据或用例已变更，重新 --emit-jobs")
    return _merge_and_publish(case_dir, case, captures, pairs, jobs, answers_map, exec_result)


# E3/A9 blocked 补采建议（v2.2.23）
BLOCK_ADVICE = {
    "form_mismatch": "形态不可判——声明形态与实测不符（旋转全败常见于折叠屏物理折叠态）："
                     "确认设备物理展开态或换可达成形态的设备后重跑补采",
    "app_not_foreground": "前台非被测应用（App 意外退出/被占，稳定性存疑）：排查关弹窗误退/"
                          "滚动触发手势后重跑补采",
    "no_evidence": "captures 为空——执行未产出判定证据，重跑执行",
}


def _env_block_reasons(case: dict, captures: list) -> list:
    """E3/A9 判定入口前置断言（v2.2.23）：返回 [(kind, reason)]，空列表=可判定。

    - E3 形态：capture 声明 form 标签（land/port 关键词）与 device_state 实测
      orientation **全量**不符 → form_mismatch（run-220220 实证：旋转失败 WARN
      后继续，竖屏截图判「横屏检测」；run-213100 FOLD-LAND 全 4 捕获点实测
      portrait 仍判横屏用例）。部分不符不阻断——混合形态是旋转/RESIZE 用例的
      合法中间态。
    - A9 前台：capture 记录 foreground_package（v2.2.23 B5 起执行侧落）≠
      case.app_package → app_not_foreground（run-213100 实证：App 退出后桌面
      截图照常判出 84.2% 通过率）。历史数据无该字段（None）→ 软放行（无从校验）。
    - captures 空 → no_evidence。"""
    if not captures:
        return [("no_evidence", "captures.json 为空——无判定证据")]
    reasons = []
    for kw, want, bad in (("land", "landscape", "portrait"), ("port", "portrait", "landscape")):
        declared = [c for c in captures if kw in (c.get("form") or "").lower()]
        mismatched = [c for c in declared
                      if (c.get("device_state") or {}).get("orientation") == bad]
        if declared and len(mismatched) == len(declared):
            reasons.append(("form_mismatch",
                            f"声明 {want} 的 {len(declared)} 个捕获点实测全部 {bad}"
                            f"（如 {declared[0].get('name')}）——形态未达成，"
                            "证据对形态类判据无效"))
            break
    app_pkg = case.get("app_package")
    if app_pkg:
        off = [c for c in captures
               if c.get("foreground_package") and c["foreground_package"] != app_pkg]
        if off:
            names = ", ".join(c.get("name", "?") for c in off[:3])
            reasons.append(("app_not_foreground",
                            f"{len(off)} 个捕获点前台非被测应用 {app_pkg}"
                            f"（{names}，前台为 {off[0].get('foreground_package')}）"
                            "——App 稳定性存疑，桌面/他应用截图对判定无效"))
    return reasons


RESULT_SCHEMA_VERSION = "ux-judge.result/v1"


def write_case_result(case_dir, case, summary):
    """Publish the versioned public result; judgment semantics remain unchanged."""
    summary["schema_version"] = RESULT_SCHEMA_VERSION
    summary["case_id"] = case.get("caseId") or os.path.basename(os.path.normpath(case_dir))
    summary["judgment_status"] = (
        "blocked" if summary.get("blocked") else
        "interrupted" if summary.get("interrupted") else "completed")
    path = os.path.join(case_dir, "result.json")
    temporary = path + ".tmp"
    with open(temporary, "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)
    os.replace(temporary, path)
    return summary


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
    # 分母 = 实执行判定项 + 形态不可达错误项（v2.2.34：error 不再隐身）
    # v2.2.61：判定中断项（interrupted）剔出分母——infra 未完成既非缺陷也非通过，
    # 单列 interrupted_items 显式展示；judged = total - interrupted 为有效判定数
    total = (sum(s.get("total", 0) for s in executed)
             + sum(s.get("total", 0) for s in errored))
    interrupted_items = sum(s.get("interrupted", 0) for s in executed)
    skipped_items = sum(s.get("skipped", 0) for s in executed)
    judged = total - interrupted_items - skipped_items
    passed = sum(s.get("passed", 0) for s in executed)
    if model is None:
        model = next((r.get("model") for s in agg for r in s.get("results", [])
                      if r.get("model")), "unknown")
    report = {"run_dir": run_dir, "generated": generated, "cases": len(agg),
              "executed_cases": len(executed), "gated_cases": len(gated),
              "blocked_cases": len(env_blocked), "error_cases": len(errored),
              # v2.2.47 分型明细（03 透传；04 方向支持矩阵数据源）
              "form_error_kinds": _kind_counts(errored),
              "blocked_kinds": _kind_counts(env_blocked),
              "pending_judgment": pending,
              "interrupted_items": interrupted_items,
              "skipped_items": skipped_items,
              "pass_rate": round(passed / judged * 100, 1) if judged else 0,
              "blocked_items": sum(s.get("blocked", 0) for s in agg),
              "audit_warnings": sum(s.get("audit_warnings", 0) for s in executed),
              "model": model,
              "tokens_total": {k: sum(s.get("tokens", {}).get(k, 0) for s in executed)
                               for k in ("prompt_tokens", "completion_tokens", "total_tokens")},
              "case_summaries": agg}
    # 原子写（v2.2.26）：先写 .tmp 再 os.replace——后台流水线模式下执行/判定进程
    # 并发刷新 03 时防读到半截 JSON（os.replace 同盘原子替换，Windows/Linux 一致）
    out = os.path.join(run_dir, "03-ux-health-report.json")
    tmp = out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    os.replace(tmp, out)
    return report


def main():
    ap = argparse.ArgumentParser(
        description="UX 检测判定作业组装与回答落盘（subagent 模式，无模型直调）")
    target = ap.add_mutually_exclusive_group()
    target.add_argument("--case-dir",
                        help="单用例目录（含 case.json + captures.json）——emit/ingest/check-input 逐例入口")
    target.add_argument("--run-dir",
                        help="run 根——仅配合 --refresh-only 聚合刷新 03（判定按 case 逐例进行）")
    ap.add_argument("--emit-jobs", action="store_true",
                    help="组装判定作业清单 judgment-jobs.json（零模型）——subagent 判定第一步")
    ap.add_argument("--ingest-answers", action="store_true",
                    help="校验 subagent 回答（subagent-answers.json）并落盘 judgments/result.json（零模型）——第三步")
    ap.add_argument("--answers", help="回答文件路径（默认 <case_dir>/subagent-answers.json）")
    ap.add_argument("--prompts", default=DEFAULT_PROMPTS_FILE, help="检测项 prompt 库 JSON")
    ap.add_argument("--items",
                    help="仅处理指定检测项 id，逗号分隔（emit 过滤作业集；ingest 与其余当前证据判定合并汇总）")
    ap.add_argument("--rejudge", action="store_true",
                    help="强制重判：忽略已落盘 judgments 全量组作业并附加补证据重判指令"
                         "（默认断点续判——合法判定即复用零作业）")
    ap.add_argument("--no-det-skip", action="store_true",
                    help="关闭 A3 前置确定性 skip（UX-H-04 树无输入节点→skip）——"
                         "输入节点词表覆盖不全的人工逃生阀")
    ap.add_argument("--refresh-only", action="store_true",
                    help="零模型只聚合刷新 run 级 03 报告（与 --run-dir 连用，不进判定路径）")
    ap.add_argument("--check-input", action="store_true",
                    help="校验证据引用与文件存在，不调用模型（判定前预检）")
    args = ap.parse_args()
    if not args.case_dir and not args.run_dir:
        ap.error("需要 --case-dir（--emit-jobs/--ingest-answers/--check-input）"
                 "或 --run-dir（--refresh-only）")
    if args.run_dir and not args.refresh_only:
        ap.error("--run-dir 仅支持 --refresh-only（subagent 判定按 --case-dir 逐例："
                 "emit → subagent 答题 → ingest）")
    if args.refresh_only and not args.run_dir:
        ap.error("--refresh-only 需与 --run-dir 连用（只聚合刷新 03 报告，不判定）")
    if (args.emit_jobs or args.ingest_answers or args.check_input) and not args.case_dir:
        ap.error("--emit-jobs/--ingest-answers/--check-input 需要 --case-dir")
    if args.answers and not args.ingest_answers:
        ap.error("--answers 仅用于 --ingest-answers")

    if args.check_input:
        try:
            with open(os.path.join(args.case_dir, "case.json"), encoding="utf-8") as f:
                case = json.load(f)
            with open(os.path.join(args.case_dir, "captures.json"), encoding="utf-8") as f:
                captures = json.load(f)
            items = load_prompt_library(args.prompts)
            pairs = normalize_detection_items(case.get("detectionItems"), items)
            if not pairs:
                raise ValueError("case.json must declare detectionItems for --check-input")
            pairs = resolve_explicit_evidence(case, pairs, captures)
            validate_capture_inputs(args.case_dir, pairs, captures)
        except (OSError, ValueError, TypeError, KeyError) as exc:
            ap.error(str(exc))
        print(json.dumps({"valid": True, "case_id": case.get("caseId"),
                          "items": len(pairs)}, ensure_ascii=False))
        return

    if args.refresh_only:
        rep = collect_run_report(args.run_dir)
        kinds = "，".join(f"{k}×{v}" for k, v in sorted(rep.get("form_error_kinds", {}).items())) or "无"
        bkk = "，".join(f"{k}×{v}" for k, v in sorted(rep.get("blocked_kinds", {}).items())) or "无"
        print(f"[refresh-only] 生成 {rep['generated']} / 门禁跳过 {rep['gated_cases']} / "
              f"环境受阻 {rep['blocked_cases']}（{bkk}）/ "
              f"执行错误（形态·真实发现）{rep['error_cases']}（{kinds}）/ "
              f"实执行 {rep['executed_cases']}，"
              f"通过率（分母含形态错误）{rep['pass_rate']}%，audit 警告 {rep['audit_warnings']} 项 "
              f"→ 03-ux-health-report.json（原子写，零模型）")
        return

    only = [x.strip() for x in args.items.split(",") if x.strip()] if args.items else None

    if args.emit_jobs:
        try:
            jobs = emit_case_jobs(args.case_dir, args.prompts, only,
                                  resume=not args.rejudge, det_skip=not args.no_det_skip)
        except FileNotFoundError as exc:
            ap.error(str(exc))
        except ValueError as exc:
            ap.error(str(exc))
        if jobs.get("env_block"):
            print(f"[emit] 证据环境受阻（{jobs['env_block']['kind']}）——"
                  "已直接写出 blocked result.json，零判定作业；直接接入即可")
            return
        if not jobs["items"]:
            print(f"[emit] 零判定作业（预判 {len(jobs['prejudged'])} 项 / 续判 "
                  f"{len(jobs['resumable'])} 项）——result.json 已直接落盘，直接接入即可")
            return
        print(f"[emit] 判定作业 {len(jobs['items'])} 项 / 确定性预判 {len(jobs['prejudged'])} 项 / "
              f"断点续判 {len(jobs['resumable'])} 项 → {JOBS_FILE_NAME}")
        for j in jobs["items"]:
            marks = " ⟨重判⟩" if j.get("rejudge") else ""
            has_baseline = any(i.get("role") == "baseline" for i in j["images"])
            print(f"  [job] {j['item_id']} {j.get('item_name', '')}"
                  f"（{len(j['images'])} 图{'，含基准图' if has_baseline else ''}）{marks}")
        return

    if args.ingest_answers:
        try:
            summary = ingest_case_answers(args.case_dir, args.prompts, args.answers)
        except FileNotFoundError as exc:
            ap.error(str(exc))
        except ValueError as exc:
            ap.error(str(exc))
        print(json.dumps({k: summary[k] for k in ("total", "passed", "failed", "skipped",
                                                  "blocked", "audit_warnings", "resumed",
                                                  "det_skipped", "rejudged", "success")},
                          ensure_ascii=False))
        for r in summary["results"]:
            flag = f" ⚠audit:{r['audit_warning']}" if r.get("audit_warning") else ""
            marks = ""
            if r.get("resumed"):
                marks += " ⟨断点续判⟩"
            if r.get("deterministic"):
                marks += " ⟨确定性skip⟩"
            if r.get("rejudged"):
                marks += " ⟨重判⟩"
            if r.get("rejudge_conflict"):
                marks += f" ⟨重判冲突:{r['rejudge_conflict']}⟩"
            print(f"  [{r['verdict'].upper():7}] {r['item_id']} {r.get('item_name','')} - "
                  f"{r.get('reason','')[:80]}{flag}{marks}")
            if r.get("verdict") == "blocked":
                print(f"          补采建议：{r.get('advice', '')}")
        if summary.get("needs_rejudge"):
            print("  [复核] 以下判定泛化（audit 警告且零量化证据），建议重判：")
            for rid in summary["needs_rejudge"]:
                print(f"    - {rid}（重发：--items {rid} --rejudge → subagent 重答 → 再 ingest）")
        return

    ap.error("需要 --emit-jobs / --ingest-answers / --check-input / --refresh-only 之一")


if __name__ == "__main__":
    main()
