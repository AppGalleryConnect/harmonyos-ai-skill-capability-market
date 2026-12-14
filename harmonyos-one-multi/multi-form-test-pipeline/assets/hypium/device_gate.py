# -*- coding: utf-8 -*-
"""
device_gate.py —— 设备-用例类型闸门（multi-form-test-pipeline 阶段3调度层，v2.2.46 多设备探测解析修复）

职责：执行前把「用例的 form 设备类型」与「实际连接设备的类型」做硬匹配——
匹配的用例绑上对应设备 SN，不匹配的显式 skip（写 result.json，报告可追溯）。

背景（run-20260921-195809-EvalCalendar 实证）：9 条用例（含 4 phone + 4 foldable）
全量跑在唯一连接的平板上——用例转换无差别把 device_sn 填成当前设备，执行循环
没有类型闸门，形态错配只能靠判定层 SYSTEM_PROMPT 规则 5 兜底（症状缓解、根源未堵）。

v2.2.27 根因修复（跨机器真机事故实证：折叠屏被判直板机 → 手机用例错绑折叠屏）。
旧分类链三重缺陷：① 关键词表与 device-matrix.md 折叠家族脱钩（漏 nova Flip /
Pocket / Pura X 等小折叠阔折叠家族）；② 只探 model+devicetype 两个字段，而真机
model 返回内部代号（实测 MatePad Pro = XYAO-W00），营销名在 const.product.name
里——stage2 方法 C 的载体根本没探测；③ 兜底静默 return "phone"（不确定时猜测，
配合闸门就是错绑事故）。

v2.2.27 分类体系（对齐 stage2-test-case-gen.md「设备能力探测」三方法 + device-matrix.md）：

  数据源：references/device-registry.json（单一事实源，与 device-matrix.md 互指防
  漂移；缺失时用内置副本并警告；--registry 可指定路径；新增设备/家族只改 JSON）。

  优先级（classify_device，逐级判定并记录依据 evidence，dry-run 打印可审计）：
     1. SN 注册表（模拟器实测口径：5555=tablet / 5557=foldable / 5559=phone）
     2. 姿态探测命中（方法 A：hidumper -s 3301 输出含姿态特征词——保守匹配，
        非空≠命中：本机平板实测该命令回 PowerManager 帮助文本，不含特征词）
     3. const.product.devicetype 含 tablet/pad/2in1 → tablet
     3.5 三折关键词命中 name 或 model → trifold（v2.2.45：「mate xt」先于折叠家族
        关键词检查——「mate x」是「mate xt」的超串，最长匹配优先即可区分；
        未注册 SN 的 Mate XT/XTs/XT2 经营销名识别，SN 注册表仍最高优先）
     4. 折叠家族关键词命中 name 或 model（方法 B/C：fold/mate x/pura x/flip/
        pocket...，"mate x" 覆盖 Mate X5/X6/X7，"pura x" 覆盖 Pura X/Max）→ foldable
     5. const.product.devicetype 含 foldable/fold → foldable
     6. 竖屏 vp 宽度（min(w,h)/(dpi/160)，RenderService 分辨率+density）<
        phone_vp_width_max(600) → phone，≥ → tablet（stage2 口径；density 不可读
        该规则不启用——device-matrix 红线：不凭分辨率硬推 vp）
     7. devicetype 含 phone → phone（兜底；折叠屏若走到这步说明 2/4/5 全失效，
        判定依据会打印出来——看到「devicetype 兜底」就该人工核设备）
     8. 全无信号 → unknown：不绑任何用例（闸门的存在意义就是防错绑——宁可显式
        skip 留痕也不静默猜 phone）；--devices-json 显式 class = 人工裁决出口

  折叠家族层（v2.2.45，class=foldable 之下再解析 fold_family ∈ wide/standard/
  small/unresolved，resolve_fold_family）：
     1. sn_families 注册表（模拟器折叠屏实测口径：5557=standard）
     2. fold_families 家族词表命中 name 或 model：wide（pura x 阔折）/
        standard（mate x 普折 X5/6/7）/ small（flip/pocket 等小折）
     3. 无命中（仅姿态/泛 fold 词判的 foldable）→ unresolved
     家族语义：执行侧仅 wide+standard 参与 fold 用例家族扇出；small/unresolved
     暂不考虑（设备在场不绑用例，打印 WARN）；--devices-json 显式 fold_family
     字段 = 人工裁决出口。

  语义（与 stage2 生成侧 requires 口径对齐，v2.2.45 家族扇出）：
     - form 闸门（一级）：case.form ∈ {phone, tablet, foldable, trifold} 必须命中某台连接设备的类型
     - fold 家族扇出（form=foldable 专属，v2.2.45）：按「在场家族集合」扇出——
       wide 与 standard 各绑定一台执行（同用例两族各跑一次，证据链独立）；
       家族内去重：同族多台在线（X5+X6+X7）只取探测顺序第一台；
       ≥2 家族参与时物化独立实例目录 cases/{id}@wide / {id}@std（case.json
       副本 + device_sn + fold_family），base 目录落「扇出模板」skip（不独立
       执行）；仅 1 家族参与时直接绑定 base 目录（布局与 v2.2.44 前一致）
     - requires 闸门（二级，仅对类型命中的设备细筛）：
         requires.models  非空 → 子串匹配 const.product.model（大小写不敏感）；
                             留占位（"<...>"）视为空 → 仅类型匹配
         requires.phone / foldable / trifold = true → 与 form 闸门同义（冗余校验）
     - 不匹配 → result.json 写 case 级 skip（llm_judge summary 格式，03-report 可聚合），
       不占设备、不调 LLM；生成侧仍全量生成（设计完整性保留，执行侧按设备/家族裁剪）
     - 迟到三折叠 WARN（用户裁决）：三折叠设备在场但本 run 无 form=trifold 用例
       （生成阶段未见三折叠）→ 打印形态覆盖缺口提醒，不自动镜像补跑

用法：
  python device_gate.py --run-dir .onemulti/output/run-xxx            # 在线探测 → dry-run 打印计划
  python device_gate.py --run-dir .onemulti/output/run-xxx --apply    # 匹配 device_sn 写回 case.json
  python device_gate.py --run-dir .onemulti/output/run-xxx --devices-json devices.json --apply  # 离线复盘
  python device_gate.py --registry path/to/device-registry.json ...  # 指定注册表路径
  python device_gate.py --selftest                           # 分类链防回归断言（离线零设备）

devices.json 格式：[{"sn": "...", "devicetype": "tablet", "model": "XYAO-W00",
                    "name": "HUAWEI MatePad Pro", "width": 1600, "height": 2560,
                    "dpi": 280, "foldable": true, "class": "tablet"}, ...]
（字段可缺；class 显式指定优先；foldable:true 等价姿态探测命中）
"""

import argparse
import json
import os
import re
import subprocess
import sys

try:
    from .contract_status import derive_contract
except ImportError:
    from contract_status import derive_contract

# GBK 控制台自愈（v2.2.22 D2）：chcp 936 下 print 中文直接 UnicodeEncodeError 崩断执行链
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

VALID_CLASSES = ("phone", "tablet", "foldable", "trifold", "unknown")

# 内置注册表副本：references/device-registry.json 缺失/损坏时的兜底（与 JSON 保持
# 同步；正常情况以 JSON 为准——单一事实源在 references/，与 device-matrix.md 互指）
_DEFAULT_REGISTRY = {
    "sn_registry": {
        "127.0.0.1:5555": "tablet",
        "127.0.0.1:5557": "foldable",
        "127.0.0.1:5559": "phone",
        "2SR0224906000877": "trifold",
    },
    # v2.2.45 折叠家族层：trifold 词（先于 fold_keywords）+ 家族注册 + 家族词表
    # v2.2.116：trifold 词表增机型词 lap-al10（XT2 怪名机如 name=HTX 按 model 分类，
    # 不再依赖 SN 登记——sn_registry 已移除 XT2 SN；机型词仅录实证型号，宽词有误纳风险）
    "trifold_keywords": ["mate xt", "lap-al10"],
    "sn_families": {"127.0.0.1:5557": "standard"},
    "fold_families": {
        "wide": ["pura x"],
        "standard": ["mate x"],
        "small": ["flip", "pocket", "xfold", "pixel fold", "magic v", "mix fold"],
    },
    "fold_keywords": ["fold", "mate x", "pura x", "flip", "pocket",
                      "xfold", "pixel fold", "magic v", "mix fold"],
    "tablet_devicetype_keywords": ["tablet", "pad", "2in1"],
    "fold_devicetype_keywords": ["foldable", "fold"],
    "posture_signal_keywords": ["posture", "foldstatus", "fold status", "foldable"],
    "phone_vp_width_max": 600,
}

_DEFAULT_REGISTRY_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "references", "device-registry.json")


def load_registry(path: str = "") -> tuple:
    """加载设备注册表 → (registry, source)。JSON 缺失/损坏 → 内置副本 + 警告。"""
    p = path or _DEFAULT_REGISTRY_PATH
    if os.path.isfile(p):
        try:
            with open(p, encoding="utf-8") as f:
                reg = json.load(f)
            merged = dict(_DEFAULT_REGISTRY)
            merged.update({k: v for k, v in reg.items() if v is not None})
            return merged, p
        except (json.JSONDecodeError, OSError) as e:
            print(f"  [WARN] 注册表 {p} 读取失败（{e}），改用内置副本")
    return dict(_DEFAULT_REGISTRY), "内置副本（未找到 references/device-registry.json）"


def classify_device(sn: str = "", devicetype: str = "", model: str = "",
                    name: str = "", width: int = 0, height: int = 0, dpi: int = 0,
                    posture_hit: bool = False, registry: dict = None,
                    screen_count: int = 0) -> tuple:
    """设备类型分类 → (class, evidence)。

    class ∈ phone | tablet | foldable | trifold | unknown；evidence = 命中规则描述
    （人读，dry-run 打印 + selftest 输出，判定依据可审计）。
    规则优先级见模块 docstring；registry 缺省用内置副本。
    """
    reg = registry or _DEFAULT_REGISTRY
    sn = (sn or "").strip()
    devicetype = (devicetype or "").strip().lower()
    model = (model or "").strip().lower()
    name = (name or "").strip().lower()

    # v2.2.82 模拟器分支（实测信号优先——模拟器重启后端口漂移，sn_registry
    # 静态映射会错位；实测信号才是「此刻这台设备是什么」的真相）：
    #   ① screen_count≥2（内外双屏同报）→ 折叠屏模拟器硬信号
    #   ② devicetype 含平板词 → tablet
    #   ③ 宽高比 aspect=max/min ≤1.6 → foldable（展开态近方形：2584/1828=1.41）；
    #      >1.6 → phone（直板竖长条：2856/1320=2.16；tablet 横屏走②）
    #   ④ 无实测信号 → 兜底 sn_registry（保持旧语义）
    # 注册表与实测冲突 → WARN_EMULATOR_SN_MISMATCH（以实测为准，截图标注源头修正）
    is_emu = "emulator" in model or "emulator" in name
    if is_emu:
        cls, ev = None, ""
        if screen_count >= 2:
            cls, ev = "foldable", (f"模拟器双屏信号（{screen_count} 个 screen 同报，"
                                   "内外屏=折叠屏模拟器，v2.2.82）")
        elif any(k in devicetype for k in reg.get("tablet_devicetype_keywords", [])):
            cls, ev = "tablet", f"模拟器 devicetype 含平板词（{devicetype}，v2.2.82）"
        elif width and height:
            aspect = max(width, height) / max(1, min(width, height))
            if aspect <= 1.6:
                cls, ev = "foldable", (f"模拟器宽高比 {aspect:.2f}≤1.6 近方形"
                                       f"（{width}x{height} 折叠展开态，v2.2.82）")
            else:
                cls, ev = "phone", (f"模拟器宽高比 {aspect:.2f}>1.6 竖长条"
                                    f"（{width}x{height} 直板，v2.2.82）")
        if cls is not None:
            reg_cls = reg.get("sn_registry", {}).get(sn)
            if reg_cls and reg_cls != cls:
                print(f"WARN_EMULATOR_SN_MISMATCH: {sn} 注册表={reg_cls} 实测={cls}"
                      f"（{ev}）——模拟器端口漂移疑似，以实测为准（截图/归档按实测类）")
            return cls, ev
    if sn in reg.get("sn_registry", {}):
        return reg["sn_registry"][sn], f"SN注册表（{sn}）"
    if posture_hit:
        return "foldable", "姿态探测命中（方法A：hidumper 3301 姿态特征词）"
    if any(k in devicetype for k in reg.get("tablet_devicetype_keywords", [])):
        return "tablet", f"devicetype 含平板词（{devicetype}）"
    # v2.2.45 三折关键词先于折叠家族词：「mate x」是「mate xt」超串，最长匹配优先
    for field_name, field_val in (("name", name), ("model", model)):
        hit = next((k for k in reg.get("trifold_keywords", []) if k in field_val), None)
        if hit:
            return "trifold", f"三折关键词「{hit}」命中 {field_name}（v2.2.45）"
    for field_name, field_val in (("name", name), ("model", model)):
        hit = next((k for k in reg.get("fold_keywords", []) if k in field_val), None)
        if hit:
            return "foldable", f"折叠关键词「{hit}」命中 {field_name}（方法B/C）"
    if any(k in devicetype for k in reg.get("fold_devicetype_keywords", [])):
        return "foldable", f"devicetype 含折叠词（{devicetype}）"
    if width and height and dpi:
        vp_max = reg.get("phone_vp_width_max", 600)
        vp_w = min(width, height) / (dpi / 160.0)
        if vp_w < vp_max:
            return "phone", f"竖屏 vp 宽 {vp_w:.0f} < {vp_max}（stage2 口径）"
        return "tablet", f"竖屏 vp 宽 {vp_w:.0f} ≥ {vp_max}（stage2 口径）"
    if "phone" in devicetype:
        return ("phone",
                "devicetype 含 phone（兜底——折叠屏走到这步说明姿态/关键词全失效，建议人工核设备）")
    return "unknown", "全探测信号无命中（不猜测；--devices-json 显式指定 class = 人工裁决）"


def resolve_fold_family(sn: str = "", model: str = "", name: str = "",
                        registry: dict = None) -> tuple:
    """foldable 之下的家族解析（v2.2.45）→ (fold_family, evidence)。

    fold_family ∈ wide(阔折) | standard(普折) | small(小折) | unresolved；
    优先级：sn_families 注册表 → fold_families 家族词表命中 name/model（wide →
    standard → small 顺序）→ 无命中 unresolved（仅姿态/泛 fold 词判的折叠屏，
    家族不明，不参与 fold 用例扇出）。词表与语义见 references/device-registry.json。
    """
    reg = registry or _DEFAULT_REGISTRY
    sn = (sn or "").strip()
    model = (model or "").strip().lower()
    name = (name or "").strip().lower()
    if sn and sn in reg.get("sn_families", {}):
        fam = reg["sn_families"][sn]
        return fam, f"sn_families 注册表（{sn}）"
    for fam, keywords in reg.get("fold_families", {}).items():
        for field_name, field_val in (("name", name), ("model", model)):
            hit = next((k for k in keywords if k in field_val), None)
            if hit:
                return fam, f"家族关键词「{hit}」命中 {field_name}（{fam}）"
    return "unresolved", "家族词表无命中（姿态/泛 fold 词判的折叠屏，家族不明）"


def _hdc_shell(sn: str, args: list, timeout: int = 10) -> str:
    """hdc -t sn shell ... → stdout（失败/超时/参数报错 → 空串）。"""
    try:
        r = subprocess.run(["hdc", "-t", sn, "shell"] + args,
                           capture_output=True, text=True, timeout=timeout,
                           encoding="utf-8", errors="replace")
        out = (r.stdout or "").strip()
    except (OSError, subprocess.TimeoutExpired):
        return ""
    # param get 失败回显格式（本机实测）：Get parameter "..." fail! errNum is:106!
    if "fail!" in out.lower():
        return ""
    return out


def read_device_density(sn: str, screen_out=None) -> int:
    """读取逻辑 densityDpi；物理 DPI<X,Y> 不能用于 px/vp 换算。未知返回0。"""
    out = _hdc_shell(sn, ["hidumper", "-s", "DisplayManagerService", "-a", "-a"], timeout=15)
    match = re.search(r"^\s*Density:\s*([0-9]+(?:\.[0-9]+)?)\s*$", out, re.M)
    if match and float(match.group(1)) > 0:
        return round(float(match.group(1)) * 160)
    out = screen_out if screen_out is not None else _hdc_shell(sn, ["hidumper", "-s", "RenderService", "-a", "screen"], timeout=15)
    return _parse_screen(out)[2]


def _parse_screen(out: str) -> tuple:
    """RenderService screen 输出 → (w, h, dpi)；解析不出 → (0, 0, 0)。

    density 正则与 probe_forms.read_density 同口径（densityDpi[xxx] / density=xxx）。
    """
    if not out:
        return 0, 0, 0
    m = re.search(r"(\d{3,4})\s*[xX×]\s*(\d{3,4})", out)
    w, h = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
    m = re.search(r"densityDpi\[(\d+)\]|density[=_ ](\d{3})", out)
    dpi = int(m.group(1) or m.group(2)) if m else 0
    return w, h, dpi


_PARAM_FIELDS = (
    ("const.product.model", "model"),
    ("const.product.name", "name"),
    ("const.product.devicetype", "devicetype"),
)


def _probe_one(sn: str, reg: dict) -> dict:
    """单台探测+分类（probe_device/probe_devices 共用，探测内容完全一致）。

    model/name/devicetype 三参数（方法 B/C 载体，name=真机营销名所在）
    + hidumper -s 3301 姿态（方法 A，特征词保守匹配，非空≠命中）
    + RenderService screen 分辨率/density（vp 口径载体）→ classify_device。
    """
    rec = {"sn": sn}
    for field, key in _PARAM_FIELDS:
        val = _hdc_shell(sn, ["param", "get", field])
        if val:
            rec[key] = val
    posture_out = _hdc_shell(sn, ["hidumper", "-s", "3301"], timeout=15)
    pl = posture_out.lower()
    rec["posture_hit"] = any(k in pl for k in reg.get("posture_signal_keywords", []))
    rec["posture_probe"] = "有数据" if posture_out else "无数据"
    screen_out = _hdc_shell(sn, ["hidumper", "-s", "RenderService", "-a", "screen"],
                            timeout=15)
    w, h, dpi = _parse_screen(screen_out)
    dpi = read_device_density(sn, screen_out)
    if w and h:
        rec["width"], rec["height"], rec["dpi"] = w, h, dpi
    screen_count = screen_out.count("screen[") if screen_out else 0  # v2.2.82 双屏信号
    rec["screen_count"] = screen_count
    rec["class"], rec["evidence"] = classify_device(
        sn, rec.get("devicetype", ""), rec.get("model", ""),
        rec.get("name", ""), w, h, dpi, rec["posture_hit"], reg, screen_count)
    if rec["class"] == "foldable":
        rec["fold_family"], rec["family_evidence"] = resolve_fold_family(
            sn, rec.get("model", ""), rec.get("name", ""), reg)
    return rec


def probe_device(sn: str, registry: dict = None) -> dict:
    """单设备探测+分类（v2.2.30：hypium_lib 旋转策略运行时复用）→ 设备档案 dict。

    与 probe_devices 的单台版完全同口径（class/evidence 字段一致）；
    注册表缺省加载 references/device-registry.json（缺失/损坏回退内置副本）。
    设备离线/探测全失败 → class='unknown'（调用方自定策略，旋转侧保守放行）。
    """
    reg = registry or load_registry()[0]
    return _probe_one(sn, reg)


def probe_devices(registry: dict = None) -> list:
    """hdc 在线探测（对齐 stage2 三方法）→ 已分类设备档案（全量循环，见 _probe_one）。"""
    reg = registry or _DEFAULT_REGISTRY
    try:
        out = subprocess.run(["hdc", "list", "targets"], capture_output=True,
                             text=True, timeout=15,
                             encoding="utf-8", errors="replace").stdout
    except (OSError, subprocess.TimeoutExpired):
        return []
    # v2.2.46：hdc list targets 输出格式跨版本差异——旧版逗号单行（[USB]sn,[USB]sn），
    # 新版换行分隔裸 SN（多设备实测 run-20260929：仅按逗号切会把两台并成一条，
    # trifold 腿整体误闸）。统一按「空白/逗号」切分，两种格式同口径解析。
    sn_list = [s.strip() for s in re.split(r"[\s,]+", out.replace("[", "").replace("]", ""))
               if s.strip() and s.strip() != "Empty"]
    return [_probe_one(sn, reg) for sn in sn_list]


def _is_placeholder(v) -> bool:
    return not v or (isinstance(v, str) and bool(re.match(r"^\s*<.*>\s*$", v)))


def device_matches_case(device: dict, case: dict) -> bool:
    """requires 二级细筛（form 一级闸门由 plan_cases 负责）。"""
    req = case.get("requires") or {}
    models = req.get("models") or []
    models = [m for m in models if not _is_placeholder(m)]
    if models:
        dm = (device.get("model") or "").lower()
        if not any(m.lower() in dm for m in models):
            return False
    # phone/foldable/trifold 布尔门禁与 form 闸门同义，此处冗余校验（防生成侧错填）
    if req.get("foldable") and device.get("class") != "foldable":
        return False
    if req.get("trifold") and device.get("class") != "trifold":
        return False
    if req.get("phone") and device.get("class") != "phone":
        return False
    return True


# v2.2.45：参与 fold 用例家族扇出的家族（wide 阔折 + standard 普折；
# small/unresolved 暂不考虑——设备在场不绑用例，闸门 WARN 提示）
FOLD_FANOUT_FAMILIES = ("wide", "standard")


def plan_cases(cases: list, devices: list) -> tuple:
    """匹配计划（v2.2.45：form=foldable 家族扇出）。

    cases:  [{case_id, form, case_dir, requires}]（case.json 摘要）
    devices: [{sn, class, model, fold_family, ...}]（已分类的连接设备档案）
    返回 (runnable, skips)：
      runnable: [{case_id, form, case_dir, source_dir, device_sn, device_class,
                  fold_family, model, fanned}]
        - 非 foldable 用例 / 仅 1 家族在场的 foldable 用例：case_dir=source_dir=base
          目录（产物布局与 v2.2.44 前完全一致，向后兼容）
        - ≥2 家族在场（wide+standard）：每族一条 runnable；case_dir=base+"@wide|@std"
          实例目录（--apply 时物化），source_dir=base 模板，fanned=True
      skips:    [{case_id, form, case_dir, reason}]
    """
    runnable, skips = [], []
    connected = "、".join(f"{d.get('class')}({d.get('sn')})" for d in devices) or "无"
    for c in cases:
        form = (c.get("form") or "").strip().lower()
        if form == "foldable":
            # v2.2.45 家族扇出：在场家族各绑一台（家族内探测序去重，同族多台只跑第一台）
            fold_devices = [d for d in devices if d.get("class") == "foldable"]
            matched = [d for d in fold_devices if device_matches_case(d, c)]
            fam_first = {}
            for d in matched:
                fam = (d.get("fold_family") or "unresolved").lower()
                fam_first.setdefault(fam, d)
            participating = {f: d for f, d in fam_first.items()
                             if f in FOLD_FANOUT_FAMILIES}
            if participating:
                fanned = len(participating) > 1
                for fam, d in participating.items():
                    tag = "wide" if fam == "wide" else "std"
                    target = c["case_dir"] + "@" + tag if fanned else c["case_dir"]
                    runnable.append({"case_id": c["case_id"], "form": form,
                                     "case_dir": target, "source_dir": c["case_dir"],
                                     "device_sn": d["sn"], "device_class": d["class"],
                                     "fold_family": fam, "model": d.get("model", ""),
                                     "fanned": fanned})
                continue
            # 无参与家族 → skip（原因按在场情况细化：家族范围 vs requires 细筛 vs 类型缺失）
            if not devices:
                reason = "设备类型不匹配：用例 form=foldable，当前无连接设备"
            elif not fold_devices:
                reason = f"设备类型不匹配：用例 form=foldable，当前连接 [{connected}]"
            elif not matched:
                reason = (f"requires 不匹配：用例 form=foldable 的 requires={c.get('requires')}"
                          f" 在 foldable 类设备中无命中（型号/门禁细筛未过）")
            else:
                fams = sorted({(d.get("fold_family") or "unresolved").lower()
                               for d in matched})
                reason = (f"折叠家族不在执行范围：在场的 foldable 家族={fams}，"
                          f"仅 wide/standard 参与家族扇出（small/unresolved 暂不考虑，"
                          f"v2.2.45；人工裁决出口：sn_families 注册或 --devices-json fold_family）")
            skips.append({"case_id": c["case_id"], "form": form,
                          "case_dir": c["case_dir"], "reason": reason})
            continue
        matched = [d for d in devices
                   if d.get("class") == form and device_matches_case(d, c)]
        if matched:
            d = matched[0]  # 家族内去重（trifold 多台在线同口径：探测序第一台）
            runnable.append({"case_id": c["case_id"], "form": form,
                             "case_dir": c["case_dir"], "source_dir": c["case_dir"],
                             "device_sn": d["sn"], "device_class": d["class"],
                             "fold_family": d.get("fold_family", ""),
                             "model": d.get("model", ""), "fanned": False})
        else:
            has_class = any(d.get("class") == form for d in devices)
            if not devices:
                reason = f"设备类型不匹配：用例 form={form}，当前无连接设备"
            elif has_class:
                reason = (f"requires 不匹配：用例 form={form} 的 requires={c.get('requires')} "
                          f"在 {form} 类设备中无命中（型号/门禁细筛未过）")
            else:
                reason = f"设备类型不匹配：用例 form={form}，当前连接 [{connected}]"
            skips.append({"case_id": c["case_id"], "form": form,
                          "case_dir": c["case_dir"], "reason": reason})
    return runnable, skips


def write_case_skip(case_dir: str, case_id: str, form: str, reason: str,
                    connected: str = "") -> tuple:
    """设备闸门 skip → result.json（llm_judge summary 兼容格式：含 total 键，
    03-ux-health-report 可聚合；verdict=skip 不进失败分母）。返回 (summary, wrote)。

    防覆写护栏：已有 llm_judge summary（result.json 含 total 键=已判定产物）时拒绝
    覆盖——重放/补跑场景下不能让闸门 skip 抹掉真实判定（数据完整性优先），
    此时 wrote=False（[KEEP] 不计入实际写入数）。
    """
    rf = os.path.join(case_dir, "result.json")
    if os.path.isfile(rf):
        try:
            with open(rf, encoding="utf-8") as f:
                prev = json.load(f)
            if "total" in prev:
                print(f"  [KEEP] {case_id} 已有判定结果，闸门不覆写（跳过 skip 落盘）")
                return prev, False
        except (json.JSONDecodeError, OSError):
            pass  # 损坏的旧文件 → 允许覆盖
    summary = {
        "case_dir": case_dir,
        "execution_status": "not_executed_gated",  # E4（v2.2.23）：与 verdict 解耦，报告分母只含 executed
        "total": 1,
        "passed": 1,          # pass|skip 计入 passed（聚合口径：verdict ∈ {pass, skip}）
        "failed": 0,
        "skipped": 1,
        "blocked": 0,
        "audit_warnings": 0,
        "success": True,
        "device_gate": {"case_form": form, "connected": connected},
        "tokens": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
        "results": [{
            "item_id": "__device_gate__",
            "item_name": "设备类型闸门（device_gate）",
            "verdict": "skip",
            "reason": reason,
            "issues": [], "checks": [], "model": "-",
        }],
    }
    # v2.2.112 流水线契约：门禁 skip → not_applicable（仅 ADAPT；UX-HEALTH-/HEALTH- 仅报告展示）
    if not str(case_id).startswith(("UX-HEALTH-", "HEALTH-")):
        summary["contract"] = derive_contract(summary)
    with open(os.path.join(case_dir, "result.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)
    return summary, True


def load_case_summaries(run_dir: str) -> list:
    """扫描 cases/*/case.json → 匹配所需摘要（case_id/form/requires/case_dir）。

    v2.2.45：跳过家族扇出实例目录（目录名含 "@"，如 {id}@wide/{id}@std）——
    闸门重放/补跑从 base 模板目录重新规划，实例目录是 --apply 的落地产物，
    再进闸门会造成重复扇出；实例目录已有判定结果时 apply_plan 防覆写 [KEEP]。
    """
    cases = []
    root = os.path.join(run_dir, "cases")
    if not os.path.isdir(root):
        return cases
    for name in sorted(os.listdir(root)):
        if "@" in name:
            continue
        cf = os.path.join(root, name, "case.json")
        if os.path.isfile(cf):
            with open(cf, encoding="utf-8") as f:
                c = json.load(f)
            cases.append({"case_id": c.get("id") or name, "form": c.get("form", ""),
                          "case_dir": os.path.dirname(cf), "requires": c.get("requires") or {}})
    return cases


def find_login_receipt(run_dir: str):
    """v2.2.98：定位 run 的 login-receipt.json（两路查找，返回路径或 None）。

    路径：run 根 login-receipt.json（mall 先例 run-20261012-112210 用 --workdir
    指到 run 根）与 login-gate/login-receipt.json（SKILL/stage3 步骤 1.5 示例
    --workdir <run>/login-gate）——两路都合法，find 按先 run 根后子目录探测。
    device_gate --apply 的登录门禁硬前置消费（见 main：缺席 → DEVICE_GATE_FAIL
    rc=1——1.5 装后登录提醒门被静默跳过的机械兜底，run-20261014-140931 漂移
    回灌）。纯函数无副作用，selftest 离线可测。"""
    if not run_dir:
        return None
    for cand in (os.path.join(run_dir, "login-receipt.json"),
                 os.path.join(run_dir, "login-gate", "login-receipt.json")):
        if os.path.isfile(cand):
            return cand
    return None


def _print_receipt_gate(receipt_path, apply: bool):
    """v2.2.98：main 的登录门禁前置输出与判定。--apply 缺席 → 硬失败提示；
    dry-run 缺席 → WARN 不阻断（复盘/演练不挡路）。返回 True=放行。"""
    if receipt_path:
        print(f"登录门禁回执：{receipt_path}（1.5 装后登录提醒门已过，v2.2.98 硬前置）")
        return True
    if apply:
        print("DEVICE_GATE_FAIL: login-receipt.json 缺席（run 根/login-gate/ 两路均无）——"
              "1.5 装后登录提醒门被跳过（时序漂移：app_meta 后、本闸门前须先过 "
              "login_gate --prompt，v2.2.98 硬前置）。先跑："
              "python assets/hypium/login_gate.py --prompt --spec login-spec.json "
              "--meta app-meta.json --sn <serial> --workdir <run>/login-gate "
              "--run-dir <run>")
        return False
    print("[WARN] login-receipt.json 缺席——dry-run 放行；--apply 时将硬失败"
          "（v2.2.98：1.5 装后登录提醒门为 4b --apply 硬前置）")
    return True


def apply_plan(runnable: list, skips: list, devices: list, apply: bool) -> int:
    """落地：匹配 device_sn 写回 case.json（--apply）；不匹配写 skip result.json（始终）。

    v2.2.45 家族扇出物化：runnable 条目 case_dir ≠ source_dir（≥2 家族）时复制
    base 模板 case.json 到实例目录 cases/{id}@wide|@std（写 device_sn/device_class/
    fold_family/instance_of）；base 目录落「扇出模板」skip（verdict=skip +
    not_executed_gated：可追溯、不独立执行、不进失败分母）。单家族/非 fold 条目
    直写 base 目录（布局与 v2.2.44 前完全一致）。实例目录已有判定结果（result.json
    含 total）→ 防覆写 [KEEP] 跳过重物化。
    返回实际写入的 skip result.json 数（[KEEP] 防覆写与扇出模板 skip 均不计）。
    """
    connected = "、".join(f"{d.get('class')}({d.get('sn')})" for d in devices) or "无"
    fanned_bases = {}
    for r in runnable:
        if not apply:
            continue
        src = r.get("source_dir") or r["case_dir"]
        dst = r["case_dir"]
        if dst == src:
            cf = os.path.join(src, "case.json")
            with open(cf, encoding="utf-8") as f:
                case = json.load(f)
            case["device_sn"] = r["device_sn"]
            case["device_class"] = r["device_class"]
            if r.get("fold_family"):
                case["fold_family"] = r["fold_family"]
            with open(cf, "w", encoding="utf-8") as f:
                json.dump(case, f, ensure_ascii=False, indent=2)
            continue
        if os.path.isfile(os.path.join(dst, "result.json")):
            print(f"  [KEEP] {r['case_id']}@{r.get('fold_family')} 实例已有判定结果，不重物化")
            continue
        os.makedirs(dst, exist_ok=True)
        with open(os.path.join(src, "case.json"), encoding="utf-8") as f:
            case = json.load(f)
        case["device_sn"] = r["device_sn"]
        case["device_class"] = r["device_class"]
        case["fold_family"] = r["fold_family"]
        case["instance_of"] = r["case_id"]
        with open(os.path.join(dst, "case.json"), "w", encoding="utf-8") as f:
            json.dump(case, f, ensure_ascii=False, indent=2)
        fanned_bases.setdefault(src, []).append(os.path.basename(dst))
    written = 0
    for s in skips:
        _, wrote = write_case_skip(s["case_dir"], s["case_id"], s["form"], s["reason"], connected)
        if wrote:
            written += 1
    for src, insts in fanned_bases.items():
        write_case_skip(src, os.path.basename(src), "foldable",
                        f"家族扇出模板：已物化实例 {'、'.join(insts)}，"
                        f"本目录不独立执行（v2.2.45 实例目录各自判定）",
                        connected)
    return written


# --selftest 断言矩阵：device-matrix.md 家族代表 + 边界场景（改注册表/规则后必须全过）
_SELFTEST = [
    ("Mate X7 真机（name=营销名，方法C）",
     {"devicetype": "phone", "model": "SCD-AL10", "name": "HUAWEI Mate X7"}, "foldable"),
    ("Mate X5 真机（双折叠）",
     {"devicetype": "phone", "model": "ALT-AL10", "name": "HUAWEI Mate X5"}, "foldable"),
    ("Mate XT 真机（三折关键词「mate xt」先于超串「mate x」→ trifold，未注册 SN 亦可识别，v2.2.45）",
     {"devicetype": "phone", "model": "GSI-AL00", "name": "HUAWEI Mate XT"}, "trifold"),
    ("Mate XT 真机（SN 注册表 → trifold）",
     {"sn": "2SR0224906000877", "devicetype": "phone", "model": "GSI-AL00",
      "name": "HUAWEI Mate XT"}, "trifold"),
    ("Mate XT2 真机（名称词 mate xt 命中 → trifold；v2.2.116 起 SN 注册表无 XT2 条目）",
     {"sn": "86K0226808000032", "devicetype": "phone", "model": "LAP-AL10",
      "name": "HUAWEI Mate XT2"}, "trifold"),
    ("Mate XT2 怪名机（name=HTX 无名称词，机型词 lap-al10 命中 model → trifold——7TZ0126628000009 实测，v2.2.116）",
     {"sn": "7TZ0126628000009", "devicetype": "phone", "model": "LAP-AL10",
      "name": "HTX"}, "trifold"),
    ("nova Flip 真机（小折叠）",
     {"devicetype": "phone", "model": "PSD-AL00", "name": "HUAWEI nova Flip"}, "foldable"),
    ("Pocket 2 真机（小折叠）",
     {"devicetype": "phone", "model": "MUD-AL00", "name": "HUAWEI Pocket 2"}, "foldable"),
    ("Pura X 真机（阔折叠）",
     {"devicetype": "phone", "model": "SCT-AL00", "name": "HUAWEI Pura X"}, "foldable"),
    ("Pura 70 直板（pura x 不误伤纯数字系）",
     {"devicetype": "phone", "model": "ABA-AL00", "name": "HUAWEI Pura 70"}, "phone"),
    ("Mate 70 直板（devicetype 兜底）",
     {"devicetype": "phone", "model": "BNE-AL00", "name": "HUAWEI Mate 70"}, "phone"),
    ("Mate 70 直板（vp 口径 392<600）",
     {"devicetype": "", "model": "BNE-AL00", "name": "HUAWEI Mate 70",
      "width": 1176, "height": 2600, "dpi": 480}, "phone"),
    ("平板（vp 口径 1051≥600）",
     {"devicetype": "", "name": "HUAWEI MatePad", "width": 1840, "height": 2765,
      "dpi": 280}, "tablet"),
    ("MatePad Pro 平板（devicetype，本机实测字段）",
     {"devicetype": "tablet", "model": "XYAO-W00", "name": "HUAWEI MatePad Pro"}, "tablet"),
    ("模拟器 5555（devicetype 平板词，实测优先）",
     {"sn": "127.0.0.1:5555", "model": "emulator", "devicetype": "tablet"}, "tablet"),
    ("模拟器 5557（无实测信号→兜底SN注册表）",
     {"sn": "127.0.0.1:5557", "model": "emulator"}, "foldable"),
    ("模拟器 5559（无实测信号→兜底SN注册表）",
     {"sn": "127.0.0.1:5559", "model": "emulator"}, "phone"),
    ("折叠模拟器·双屏硬信号（5557 实况：内外屏同报）",
     {"sn": "127.0.0.1:5557", "model": "emulator", "devicetype": "phone",
      "width": 1828, "height": 2584, "screen_count": 2}, "foldable"),
    ("折叠模拟器·单屏宽高比（无 screen_count 也能判：1.41≤1.6）",
     {"sn": "127.0.0.1:7777", "model": "emulator", "devicetype": "phone",
      "width": 1828, "height": 2584}, "foldable"),
    ("直板模拟器·宽高比（5555 漂移实况：2.16>1.6）",
     {"sn": "127.0.0.1:5559", "model": "emulator", "devicetype": "phone",
      "width": 1320, "height": 2856}, "phone"),
    ("平板模拟器·横屏（5559 实况 2880x1920 + devicetype）",
     {"sn": "127.0.0.1:5555", "model": "emulator", "devicetype": "tablet",
      "width": 2880, "height": 1920, "screen_count": 1}, "tablet"),
    ("端口漂移防御（漂到 5555 的折叠模拟器：双屏覆盖注册表 tablet）",
     {"sn": "127.0.0.1:5555", "model": "emulator", "devicetype": "phone",
      "width": 1828, "height": 2584, "screen_count": 2}, "foldable"),
    ("姿态命中（方法A，型号无关键词也判折叠）",
     {"devicetype": "phone", "model": "FOO-AL00", "name": "HUAWEI Foo",
      "posture_hit": True}, "foldable"),
    ("MateBook Fold（devicetype=2in1 平板词优先于折叠关键词）",
     {"devicetype": "2in1", "model": "WXX-AL00", "name": "HUAWEI MateBook Fold"}, "tablet"),
    ("model 关键词命中（无 name 场景）",
     {"devicetype": "phone", "model": "Pixel Fold", "name": ""}, "foldable"),
    ("全信号缺失 → unknown 不猜测",
     {"sn": "8XY123456", "model": "", "name": "", "devicetype": ""}, "unknown"),
]

# v2.2.45 家族层断言：resolve_fold_family（wide/standard 参与扇出，其余暂不考虑）
_FAMILY_SELFTEST = [
    ("Pura X Max（阔折 wide）",
     {"model": "HOP-AL00", "name": "HUAWEI Pura X Max"}, "wide"),
    ("Pura X（阔折 wide）",
     {"model": "SCT-AL00", "name": "HUAWEI Pura X"}, "wide"),
    ("Mate X5（普折 standard）",
     {"model": "ALT-AL10", "name": "HUAWEI Mate X5"}, "standard"),
    ("Mate X7（普折 standard）",
     {"model": "SCD-AL10", "name": "HUAWEI Mate X7"}, "standard"),
    ("nova Flip（小折 small·不参与扇出）",
     {"model": "PSD-AL00", "name": "HUAWEI nova Flip"}, "small"),
    ("Pixel Fold（小折 small·不参与扇出）",
     {"model": "Pixel Fold", "name": ""}, "small"),
    ("模拟器 5557（sn_families 注册 → standard）",
     {"sn": "127.0.0.1:5557", "model": "emulator"}, "standard"),
    ("姿态命中无家族词（unresolved·不参与扇出，人工裁决出口）",
     {"model": "FOO-AL00", "name": "HUAWEI Foo"}, "unresolved"),
]


def run_selftest(registry: dict) -> int:
    """分类链防回归断言（--selftest，离线零设备）。返回失败数（0=全过）。"""
    fails = 0
    for desc, fields, expected in _SELFTEST:
        got, evidence = classify_device(registry=registry, **fields)
        ok = got == expected
        if not ok:
            fails += 1
        mark = "PASS" if ok else "FAIL"
        extra = "" if ok else f"（预期 {expected}）"
        print(f"  [{mark}] {desc} → {got}{extra}  依据：{evidence}")
    total = len(_SELFTEST)
    # v2.2.45：折叠家族层断言（resolve_fold_family）
    for desc, fields, expected in _FAMILY_SELFTEST:
        got, evidence = resolve_fold_family(registry=registry, **fields)
        ok = got == expected
        if not ok:
            fails += 1
        mark = "PASS" if ok else "FAIL"
        extra = "" if ok else f"（预期 {expected}）"
        print(f"  [{mark}] {desc} → {got}{extra}  依据：{evidence}")
        total += 1  # 逐条计数（v2.2.47 修复：旧代码循环内 total += len(_FAMILY_SELFTEST) 使分母虚胀 8×8）
    # v2.2.47：form_tables 旋转通道回执表断言（离线零设备）——registry 结构
    # lint（纯 JSON）+ FormExecutor 纯函数回执解析（parse_dms_events/load_
    # rotation_table，需 hypium pip 包——缺包 WARN 跳过不计数，selftest 在无
    # 设备环境仍可全绿）。改 form_tables/回执解析后必须全过。
    ft = (registry or {}).get("form_tables") or {}
    _ft_checks = [
        ("form_tables 双机条目存在（XT 2SR0224906000877 / X5 22N0223A17012182）",
         all(k in ft for k in ("2SR0224906000877", "22N0223A17012182"))
         and isinstance(ft.get("2SR0224906000877"), dict)
         and isinstance(ft.get("22N0223A17012182"), dict)),
        ("XT full.landscape = uitest_rpc ROTATION_90（2026-09-29 标定 2/2 回执）",
         ((ft.get("2SR0224906000877") or {}).get("full") or {}).get("landscape", {})
         .get("steps") == [{"ch": "uitest_rpc", "arg": "ROTATION_90"}]),
        ("XT expanded.landscape 标定 rotation_channel_dead（M 档受理漂移实证）",
         ((ft.get("2SR0224906000877") or {}).get("expanded") or {})
         .get("landscape", {}).get("verdict") == "rotation_channel_dead"),
        ("X5 expanded.landscape 标定 rotation_locked_by_app（app 锁竖屏=真实发现）",
         ((ft.get("22N0223A17012182") or {}).get("expanded") or {})
         .get("landscape", {}).get("verdict") == "rotation_locked_by_app"),
        ("form_tables 全部 step.ch 合法（sa4607/uitest_rpc）且 verdict ∈ 分型集",
         all(isinstance(s, dict) and s.get("ch") in ("sa4607", "uitest_rpc")
             and isinstance(s.get("arg"), str)
             for sn in ft.values() if isinstance(sn, dict)
             for fk, fv in sn.items() if isinstance(fv, dict)
             for oc, ocfg in fv.items() if isinstance(ocfg, dict)
             for s in (ocfg.get("steps") or []))
         and all((ocfg.get("verdict") or "") in
                 ("", "form_unreachable", "rotation_locked_by_app",
                  "rotation_channel_dead", "assist_timeout")
                 for sn in ft.values() if isinstance(sn, dict)
                 for fk, fv in sn.items() if isinstance(fv, dict)
                 for oc, ocfg in fv.items() if isinstance(ocfg, dict))),
    ]
    for desc, ok in _ft_checks:
        total += 1
        if not ok:
            fails += 1
        mark = "PASS" if ok else "FAIL"
        print(f"  [{mark}] {desc}  依据：v2.2.47 form_tables lint（registry {os.path.basename(_DEFAULT_REGISTRY_PATH) if os.path.isfile(_DEFAULT_REGISTRY_PATH) else '内嵌'}）")
    try:
        import hypium_lib as _hl  # 同目录；runtime 导入无环（device_gate 为懒加载方）
        total += 2
        ev = _hl.parse_dms_events(
            "[09-29 14:23:48.109]: screenId: 0 rotation: 0 width: 3184 height: 2232 type: ROTATION_BEGIN\n"
            "noise line\n"
            "[09-29 14:23:48.530]: screenId: 0 rotation: 0 width: 3184 height: 2232 type: ROTATION_END")
        ok = (len(ev) == 2 and ev[0]["type"] == "ROTATION_BEGIN"
              and ev[0]["portrait"] is False and ev[1]["ts"] > ev[0]["ts"])
        print(f"  [{'PASS' if ok else 'FAIL'}] parse_dms_events 回执解析（噪声行剔除+时序+朝向布尔）"
              f"  依据：v2.2.47 纯函数（XT 实证事件格式）")
        if not ok:
            fails += 1
        ok2 = (_hl.load_rotation_table("UNKNOWN_SN") == {}
               and _hl.load_rotation_table("2SR0224906000877").get("full", {})
               .get("landscape", {}).get("steps", [{}])[0].get("ch") == "uitest_rpc")
        print(f"  [{'PASS' if ok2 else 'FAIL'}] load_rotation_table 加载/降级（未知 SN→空表，XT full RPC 条目）"
              f"  依据：v2.2.47 FormExecutor 表加载")
        if not ok2:
            fails += 1
    except ImportError:
        print("  [WARN] parse_dms_events/load_rotation_table 断言跳过：hypium_lib "
              "导入失败（缺 hypium pip 包）——离线 JSON lint 已覆盖")
    # v2.2.98：login-receipt 定位断言（find_login_receipt 两路查找——run 根/
    # login-gate/ 子目录；mall 先例 run-20261012-112210 落 run 根、SKILL/stage3
    # 步骤 1.5 示例落 login-gate/，两路都合法）
    import tempfile as _tf
    with _tf.TemporaryDirectory() as tdr:
        total += 1
        _r1 = find_login_receipt(tdr) is None
        print(f"  [{'PASS' if _r1 else 'FAIL'}] find_login_receipt 空 run 目录 → None"
              f"  依据：v2.2.98 --apply 硬前置缺席语义（rc=1）")
        if not _r1:
            fails += 1
        _p2 = os.path.join(tdr, "login-receipt.json")
        with open(_p2, "w", encoding="utf-8") as f:
            f.write("{}")
        total += 1
        _r2 = find_login_receipt(tdr) == _p2
        print(f"  [{'PASS' if _r2 else 'FAIL'}] find_login_receipt run 根命中"
              f"  依据：mall 先例 --workdir <run> 根")
        if not _r2:
            fails += 1
        os.remove(_p2)
        _p3 = os.path.join(tdr, "login-gate", "login-receipt.json")
        os.makedirs(os.path.dirname(_p3), exist_ok=True)
        with open(_p3, "w", encoding="utf-8") as f:
            f.write("{}")
        total += 1
        _r3 = find_login_receipt(tdr) == _p3
        print(f"  [{'PASS' if _r3 else 'FAIL'}] find_login_receipt login-gate/ 子目录"
              f"命中  依据：SKILL/stage3 1.5 示例 --workdir <run>/login-gate")
        if not _r3:
            fails += 1
    # v2.2.44：内嵌副本 ↔ references/device-registry.json 一致性闸门（同键必同值）。
    # 堵 v1.7/v1.8 两次「改 JSON 忘改内嵌」的手工双改漂移；JSON 缺失=兜底路径
    # 合法不算失败（fallback 语义不变，load_registry 已打印来源行）。
    if os.path.isfile(_DEFAULT_REGISTRY_PATH):
        total += 1
        try:
            with open(_DEFAULT_REGISTRY_PATH, encoding="utf-8") as f:
                reg_json = {k: v for k, v in json.load(f).items() if v is not None}
            drift = sorted(k for k in _DEFAULT_REGISTRY
                           if k in reg_json and reg_json[k] != _DEFAULT_REGISTRY[k])
            mark = "PASS" if not drift else "FAIL"
            detail = "同键同值" if not drift else "漂移键：" + ", ".join(drift)
            print(f"  [{mark}] 内嵌副本↔device-registry.json 一致性 → {detail}"
                  f"  依据：v2.2.44 双源闸门（内嵌 {len(_DEFAULT_REGISTRY)} 个分类键）")
            if drift:
                fails += 1
        except (json.JSONDecodeError, OSError) as e:
            total -= 1
            print(f"  [WARN] 一致性闸门跳过：JSON 读取失败（{e}）——load_registry 已兜底")
    note = "" if not fails else "（注册表与 device-matrix 家族疑似漂移，先核对 references/device-registry.json）"
    print(f"selftest：{total - fails}/{total} 通过{note}")
    return fails


def main():
    ap = argparse.ArgumentParser(description="设备-用例类型闸门：form × 连接设备类型硬匹配")
    ap.add_argument("--run-dir", help="run 根目录（含 cases/*/case.json；--selftest 时可省）")
    ap.add_argument("--devices-json", help="设备档案 JSON（离线/测试；缺省则 hdc 在线探测")
    ap.add_argument("--registry", help="设备注册表 JSON（缺省 references/device-registry.json）")
    ap.add_argument("--apply", action="store_true",
                    help="把匹配 device_sn 写回 case.json（skip result.json 无条件写）；"
                         "v2.2.98 起硬前置 1.5 装后登录提醒门 login-receipt.json（缺席=rc=1）")
    ap.add_argument("--selftest", action="store_true",
                    help="分类链防回归断言（离线零设备，改注册表/规则后必跑）")
    args = ap.parse_args()

    reg, reg_src = load_registry(args.registry)
    print(f"设备注册表：{reg_src}")

    if args.selftest:
        sys.exit(1 if run_selftest(reg) else 0)

    if not args.run_dir:
        ap.error("--run-dir 必填（或改用 --selftest）")

    # v2.2.98 登录门禁硬前置：1.5 装后登录提醒门（login_gate --prompt）必须在
    # 4b 设备闸门 --apply 之前完成——app_meta 装包后到本闸门之间插入探索性设备
    # 操作会把「软窗口」提醒门挤没（run-20261014-140931 实证：摸底探查期间用户
    # 全程不知情，登录门禁被静默跳过）。机械兜底：receipt 缺席 → --apply 硬失败
    # rc=1；dry-run WARN（离线复盘 --devices-json 同受检查，历史 run 均有 receipt）。
    receipt_path = find_login_receipt(args.run_dir)
    if not _print_receipt_gate(receipt_path, args.apply):
        sys.exit(1)

    if args.devices_json:
        with open(args.devices_json, encoding="utf-8") as f:
            devices = json.load(f)
        for d in devices:
            if d.get("class"):
                d["evidence"] = d.get("evidence") or "devices.json 显式指定 class（人工裁决）"
            else:
                d["class"], d["evidence"] = classify_device(
                    d.get("sn", ""), d.get("devicetype", ""), d.get("model", ""),
                    d.get("name", ""), d.get("width", 0), d.get("height", 0),
                    d.get("dpi", 0) or d.get("density", 0), bool(d.get("foldable")), reg,
                    d.get("screen_count", 0))
            # v2.2.45：折叠家族层（仅 foldable；trifold 不走家族扇出。显式 fold_family = 人工裁决出口）
            if d.get("class") == "foldable" and not d.get("fold_family"):
                d["fold_family"], d["family_evidence"] = resolve_fold_family(
                    d.get("sn", ""), d.get("model", ""), d.get("name", ""), reg)
    else:
        devices = probe_devices(reg)

    cases = load_case_summaries(args.run_dir)
    if not cases:
        ap.error(f"{args.run_dir} 下无 cases/*/case.json")

    print("连接设备：")
    for d in devices:
        print(f"  {d.get('sn')}  class={d.get('class')}  model={d.get('model', '?')}"
              f"  name={d.get('name', '?')}  devicetype={d.get('devicetype', '?')}")
        if d.get("fold_family"):
            print(f"    fold_family={d['fold_family']}  依据：{d.get('family_evidence', '?')}")
        print(f"    依据：{d.get('evidence', '?')}")
        if d.get("class") == "unknown":
            print(f"  [WARN] {d.get('sn')} 无法分类（不猜测、不绑用例）——"
                  f"可用 --devices-json 显式指定 class")
        if (d.get("class") == "foldable"
                and (d.get("fold_family") or "unresolved") not in FOLD_FANOUT_FAMILIES):
            print(f"  [WARN] {d.get('sn')} 家族 {d.get('fold_family') or 'unresolved'} "
                  f"暂不参与 fold 用例扇出（v2.2.45 仅 wide/standard；其余折叠类型不考虑）")

    runnable, skips = plan_cases(cases, devices)
    # v2.2.45 迟到三折叠（用户裁决）：三折叠在场但无 trifold 用例 → 形态覆盖缺口 WARN
    if (any(d.get("class") == "trifold" for d in devices)
            and not any((c.get("form") or "").strip().lower() == "trifold" for c in cases)):
        print("[WARN] 三折叠设备在场但本 run 无 form=trifold 用例（生成阶段未见三折叠连接）"
              "——形态覆盖缺口；如需三折覆盖，回阶段2重放生成（迟到三折叠不自动镜像补跑）")
    print(f"\n执行计划：{len(runnable)} 条可跑 / {len(skips)} 条设备闸门 skip"
          f"{'（dry-run，未写回 device_sn）' if not args.apply else ''}")
    for r in runnable:
        extra = f"  实例={os.path.basename(r['case_dir'])}" if r.get("fanned") else ""
        if r["form"] == "foldable":
            extra += f"  fold_family={r.get('fold_family', '?')}"
        print(f"  [RUN ] {r['case_id']}  form={r['form']}  → {r['device_sn']}{extra}")
    for s in skips:
        print(f"  [SKIP] {s['case_id']}  {s['reason']}")

    written = apply_plan(runnable, skips, devices, args.apply)
    if skips:
        kept = len(skips) - written
        note = f"（其中 {kept} 个已有判定结果 [KEEP] 未覆写）" if kept else ""
        print(f"\n已写 {written} 个 skip result.json（verdict=skip，不进失败分母）{note}")


if __name__ == "__main__":
    main()
