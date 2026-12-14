"""只读选择已有 Adapt 证据适用的 Health；不修改 Adapt，不连接设备。"""
import json
from pathlib import Path

SCHEMA = "onemulti.supplementary-health/v1"
HEALTH_IDS = {f"UX-H-{n:02d}" for n in range(1, 7)}


def _capture_tier(captures):
    """采证 device_state → 断点档（v2.2.144，UX-H-01 断点豁免用）。

    口径与 UX-H-01 断点定档同源：vp = display_width px ÷ (density ÷ 160)，
    <600=sm、<840=md、<1440=lg、≥1440=xl。保守口径：任一采证为 sm、任一采证
    缺 px/density 无法定档、或采证列表为空 → 一律返回 'sm'（保留检测，不误
    豁免）；全部采证落在 md/lg/xl 才返回豁免档。
    """
    tiers = set()
    for cap in captures:
        state = cap.get("device_state") or {}
        width, density = state.get("display_width"), state.get("density")
        if not width or not density:
            return "sm"
        vp = width / (density / 160)
        tiers.add("sm" if vp < 600 else "md" if vp < 840 else "lg" if vp < 1440 else "xl")
    return "sm" if "sm" in tiers or not tiers else next(iter(tiers))


def partition(result, case=None):
    marker = (case or {}).get("supplementaryHealth") or result.get("supplementary_health") or {}
    rows = result.get("results", [])
    if marker.get("schema") != SCHEMA:
        return rows, []
    health = set(marker.get("healthItemIds", []))
    return ([r for r in rows if r.get("item_id") not in health],
            [r for r in rows if r.get("item_id") in health])


def summary(rows):
    counts = {v: sum(r.get("verdict") == v and not r.get("interrupted") for r in rows)
              for v in ("pass", "fail", "skip", "blocked")}
    counts["interrupted"] = sum(bool(r.get("interrupted")) for r in rows)
    counts["total"] = len(rows)
    counts["verdict"] = ("error" if counts["interrupted"] else "fail" if counts["fail"] else
                         "blocked" if counts["blocked"] else "pass" if counts["pass"] else
                         "not_applicable" if rows else "pending_judgment")
    return counts


def select_health(case_dir, prompts):
    folder = Path(case_dir).resolve()
    case_path = folder / "case.json"
    case = json.loads(case_path.read_text(encoding="utf-8-sig"))
    captures = json.loads((folder / "captures.json").read_text(encoding="utf-8-sig"))
    if not isinstance(captures, list):
        raise ValueError("captures.json 必须是列表")
    by_id = {}
    for cap in captures:
        cid = cap.get("capture_id")
        if not cid or cid in by_id:
            raise ValueError("capture_id 必须非空且唯一")
        by_id[cid] = cap
    evidence = case.get("healthEvidence", {})
    if not isinstance(evidence, dict):
        raise ValueError("healthEvidence 必须是角色到 capture ID 数组的映射")
    rules = json.loads(Path(prompts).read_text(encoding="utf-8-sig"))["items"]
    rules = {r["id"]: r for r in rules if r.get("id") in HEALTH_IDS}
    if set(rules) != HEALTH_IDS:
        raise ValueError("所选 ux-judge 必须提供 UX-H-01 至 UX-H-06 证据契约")
    roles = set()
    for rid, rule in rules.items():
        requirements = rule.get("evidenceRequirements")
        if not requirements or any(not isinstance(r.get("role"), str) or not r["role"] or
                                   type(r.get("min")) is not int or r["min"] < 0 for r in requirements):
            raise ValueError("无效证据契约：" + rid)
        roles.update(r["role"] for r in requirements)
    for role, ids in evidence.items():
        if role not in roles:
            raise ValueError("所选 ux-judge 未定义证据角色：" + role)
        if not isinstance(ids, list) or any(not isinstance(i, str) for i in ids) or len(set(ids)) != len(ids):
            raise ValueError("证据角色必须绑定不重复的 capture ID 数组：" + role)
        for cid in ids:
            if cid not in by_id:
                raise ValueError("未知 capture ID：" + cid)
            for field in ("screenshot", "layout_tree"):
                name = by_id[cid].get(field)
                if not isinstance(name, str) or not name:
                    raise ValueError(cid + " 缺少 " + field)
                path = (folder / name).resolve()
                if not path.is_relative_to(folder) or not path.is_file():
                    raise ValueError("证据不存在或越出 case：" + str(path))
    # 仅补全已声明的真实页面视图，不根据文件名或采集 ID 推断场景。
    if "page_views" in roles:
        views = list(evidence.get("page_views", []))
        for source in ("page_top", "before_scroll", "after_scroll"):
            for cid in evidence.get(source, []):
                if cid not in views:
                    views.append(cid)
        if views:
            evidence["page_views"] = views
    case["healthEvidence"] = evidence
    prior = case.get("supplementaryHealth") or {}
    old_health = set(prior.get("healthItemIds", [])) if prior.get("schema") == SCHEMA else set()
    items = [i for i in case.get("detectionItems", []) if not isinstance(i, dict) or i.get("itemId") not in old_health]
    if not items or any(not isinstance(i, dict) or i.get("itemId") in HEALTH_IDS for i in items):
        raise ValueError("必须保留自定义 Adapt 检测项；UX-H ID 专用于附加 Health")
    added, excluded = [], {}
    tier = _capture_tier(captures)
    for rid in sorted(HEALTH_IDS):
        # UX-H-01 断点豁免（v2.2.144，用户裁决 2026-10-27）：仅 sm 档检测留白；
        # md/lg/xl 不挂载 → 不判定 → 报告按实际条目聚合自然无此项。豁免原因记入
        # excluded 留痕（沿用「已有证据不足」同款审计模式）。
        if rid == "UX-H-01" and tier in ("md", "lg", "xl"):
            excluded[rid] = "断点豁免：md/lg/xl 不检测留白"
            continue
        requirements = rules[rid].get("evidenceRequirements")
        binding = {r["role"]: evidence.get(r["role"], []) for r in requirements}
        missing = [r["role"] for r in requirements if len(binding[r["role"]]) < r["min"]]
        if missing:
            excluded[rid] = "已有证据不足：" + ", ".join(missing)
            continue
        if rid in ("UX-H-02", "UX-H-04"):
            # 可选的滚动序列可以包含前后截图；仅检查互斥的前后角色。
            pair = ("before_scroll", "after_scroll") if rid == "UX-H-02" else ("before_keyboard", "keyboard_shown")
            groups = [binding.get(role, []) for role in pair]
            def paths(ids):
                return {str((folder / by_id[c]["screenshot"]).resolve()).casefold() for c in ids}
            if any(set(a) & set(b) or paths(a) & paths(b) for n, a in enumerate(groups) for b in groups[n+1:]):
                excluded[rid] = "前后时刻不能复用同一 capture"
                continue
        items.append({"itemId": rid, "evidence": binding})
        added.append(rid)
    return {"schema": SCHEMA, "healthItemIds": added, "excluded": excluded}, [i for i in items if i["itemId"] in added], evidence
