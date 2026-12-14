"""从已采集的 Adapt 证据生成独立 Health case；不操作设备或调用模型。"""
import hashlib
import json
from pathlib import Path
import re
import shutil
import tempfile

SCHEMA = "onemulti.health-evidence/v1"


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write(path, value):
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    temp.replace(path)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False,
                                     separators=(",", ":")).encode()).hexdigest()


def health_cases(root):
    cases = [read(p) for p in sorted((Path(root) / "cases").glob("*/case.json"))]
    return [c for c in cases if c.get("healthEvidenceSet", {}).get("schema") == SCHEMA]


def prepare(root, case_ids, prompts):
    """在当前 run 内按完整证据绑定去重；来源 Adapt 始终只读。

    v2.2.148：config 参数随判定模型 = 平台当前模型（subagent 模式）退役——
    用例身份只含契约（prompts 指纹）；model_config 键位保留 None 以兼容
    config=None 时代已落盘 HEALTH-* 用例的指纹比对。"""
    if __package__:
        from .supplementary_health import select_health
    else:
        from supplementary_health import select_health
    root = Path(root).resolve()
    lock = root / ".health-cases.lock"
    with lock.open("x"):
        pass
    try:
        generated = []
        for cid in dict.fromkeys(case_ids):
            if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", cid):
                raise ValueError("不安全的 case ID")
            folder = root / "cases" / cid
            if folder.resolve().parent != (root / "cases").resolve():
                raise ValueError("case 路径越界")
            case = read(folder / "case.json")
            if case.get("category") not in (None, "adapt", "ux-adapt"):
                raise ValueError("Health 来源必须是 Adapt case")
            receipt = read(folder / "execution-receipt.json")
            if receipt.get("status") not in ("executed", "completed") or (
                    "capture_count" in receipt and receipt["capture_count"] != len(read(folder / "captures.json"))):
                raise ValueError("Health 来源必须有与实际采证数量一致的有效执行回执")
            marker, items, evidence = select_health(folder, prompts)
            if not items:
                continue
            captures = {c["capture_id"]: c for c in read(folder / "captures.json")}
            used = sorted({v for item in items for values in item["evidence"].values() for v in values})
            normalized, files, occurrences = {}, {}, {}
            for capture_id in used:
                cap = captures[capture_id]
                paths = {k: folder / cap[k] for k in ("screenshot", "layout_tree")}
                content = {k: hashlib.sha256(p.read_bytes()).hexdigest() for k, p in paths.items()}
                # v2.2.142：目录/文件名截断摘要前 24 位（96 bit，单 run 规模碰撞可忽略），
                # 防止深层 run 路径下证据文件超过 Windows MAX_PATH(260)；fingerprint
                # 仍存完整 evidence_id，复用校验语义不变（跨版本旧长名目录不匹配属预期）。
                base = "capture-" + digest(dict(content=content, device_state=cap.get("device_state"), form=cap.get("form")))[:24]
                ordinal = occurrences.get(base, 0)
                occurrences[base] = ordinal + 1
                key = base + "-" + str(ordinal)
                normalized[capture_id] = key
                files[key] = (cap, paths, content)
            bindings = [{"itemId": i["itemId"], "evidence": {role: sorted(set(normalized[v] for v in values))
                        for role, values in i["evidence"].items()}} for i in items]
            identity = dict(page={k: (case.get("pageIdentity") or {}).get(k, "") for k in ("sourcePath", "state")}, device_sn=case.get("device_sn"),
                            app_package=case.get("app_package"), bindings=bindings,
                            model_config=None,
                            contract=hashlib.sha256(Path(prompts).read_bytes()).hexdigest())
            evidence_id = digest(identity)
            health_id = "HEALTH-" + evidence_id[:24]
            target = root / "cases" / health_id
            if target.exists():
                health = read(target / "case.json")
                if health.get("healthEvidenceSet", {}).get("fingerprint") != evidence_id:
                    raise ValueError("Health 目录与证据身份不一致")
                if health.get("detectionItems") != bindings:
                    raise ValueError("Health 检查项已改变，不能复用")
                saved = read(target / "captures.json")
                if {c["capture_id"] for c in saved} != set(files) or len(saved) != len(files):
                    raise ValueError("Health 采证数量或身份已改变")
                for record in saved:
                    key = record["capture_id"]
                    if key not in files:
                        raise ValueError("Health 采证身份已改变")
                    for field, expected in files[key][2].items():
                        path = (target / record[field]).resolve()
                        if not path.is_relative_to(target.resolve()) or not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != expected:
                            raise ValueError("Health 证据已改变，不能复用")
                sources = health["healthEvidenceSet"]["sourceCaseIds"]
                if cid not in sources:
                    sources.append(cid)
                    write(target / "case.json", health)
            else:
                with tempfile.TemporaryDirectory(prefix=".health-stage-", dir=root) as staging:
                    destination = Path(staging) / health_id
                    destination.mkdir()
                    (destination / "screenshots").mkdir()
                    (destination / "layout_trees").mkdir()
                    out = []
                    for key, (cap, paths, _) in sorted(files.items()):
                        record = {"capture_id": key, "name": key, "device_state": cap.get("device_state"), "form": cap.get("form")}
                        for field, subdir in (("screenshot", "screenshots"), ("layout_tree", "layout_trees")):
                            relative = f"{subdir}/{key}{paths[field].suffix}"
                            shutil.copy2(paths[field], destination / relative)
                            record[field] = relative
                        out.append(record)
                    health = {k: case[k] for k in ("page", "pageName", "pageIdentity", "device_sn", "app_package", "form") if k in case}
                    health.update(id=health_id, caseId=health_id, category="ux-health",
                                  title="Health · " + str(case.get("page", cid)), evidence_schema="ux-judge.evidence/v1",
                                  capturePoints=[dict(id=c["capture_id"], description="复用 Adapt 已标注场景的实际采证") for c in out],
                                  detectionItems=bindings, supplementaryHealth=dict(marker, independent=True),
                                  healthEvidenceSet=dict(schema=SCHEMA, fingerprint=evidence_id, sourceCaseIds=[cid]))
                    write(destination / "captures.json", out)
                    write(destination / "case.json", health)
                    write(destination / "execution-receipt.json", dict(status="executed", capture_count=len(out),
                          reason="复用 Adapt 实际采证，无额外设备操作", evidenceSetId=evidence_id))
                    destination.replace(target)
            if health_id not in generated:
                generated.append(health_id)
        return generated
    finally:
        lock.unlink(missing_ok=True)
