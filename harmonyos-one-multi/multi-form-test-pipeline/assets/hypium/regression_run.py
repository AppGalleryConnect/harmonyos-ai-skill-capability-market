"""历史 Adapt Case 回归准备：只读来源，重建独立 run，不操作设备。"""
import argparse
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys

if __package__:
    from .new_run import create_run
    from .issue_execution_plan import build_plan, write_artifacts
else:
    from new_run import create_run
    from issue_execution_plan import build_plan, write_artifacts


RUNTIME_FIELDS = {
    "result", "results", "exec_result", "execution_status", "status", "lifecycle",
    "executionBinding", "executionReceipt", "execution_receipt", "captures",
    "groupId", "executionUnitId", "run_dir", "runDir", "case_dir", "caseDir",
    "execution_review", "post_judgment_review", "supplementaryHealth",
    "supplementary_health", "regressionSource", "reason", "verdict",
    "success", "passed", "failed", "skipped", "blocked", "error",
    "duration_ms", "elapsed_seconds", "token_usage", "usage", "started_at",
    "finished_at", "updated_at", "evidence", "screenshots", "layout_trees",
}


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def validate_request(request):
    if not isinstance(request, dict) or set(request) != {"mode", "sourceRun", "caseIds"}:
        raise ValueError("回归输入仅接受 mode、sourceRun、caseIds 三个字段")
    if request["mode"] != "regression":
        raise ValueError("mode 必须为 regression")
    if not isinstance(request["sourceRun"], str) or not request["sourceRun"].strip():
        raise ValueError("sourceRun 必须为历史 run 目录")
    if not Path(request["sourceRun"]).is_absolute():
        raise ValueError("sourceRun 必须为绝对路径")
    ids = request["caseIds"]
    if not isinstance(ids, list) or not ids:
        raise ValueError("caseIds 必须为非空数组")
    if any(not isinstance(cid, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", cid) for cid in ids):
        raise ValueError("caseIds 必须使用安全、精确的 Case ID")
    return list(dict.fromkeys(ids))


def connected_devices(hdc="hdc"):
    result = subprocess.run([hdc, "list", "targets"], capture_output=True, text=True,
                            encoding="utf-8", errors="replace", timeout=20)
    if result.returncode:
        raise ValueError("无法获取已连接设备：" + result.stderr.strip())
    return {line.strip() for line in result.stdout.splitlines()
            if line.strip() and not line.strip().startswith("[")}


def reject_historical_paths(value, source):
    """不能让新任务的采证/判定字段继续指向旧 run。"""
    if isinstance(value, str):
        if str(source).replace("\\", "/").lower() in value.replace("\\", "/").lower():
            raise ValueError("Case 定义包含历史 run 绝对路径，请先将定义改为可复用的相对路径")
    elif isinstance(value, dict):
        for item in value.values():
            reject_historical_paths(item, source)
    elif isinstance(value, list):
        for item in value:
            reject_historical_paths(item, source)


def clean_definition(original, source):
    """共用测试定义复制规则；不携带历史状态或旧证据路径。"""
    if original.get("healthEvidenceSet") or original.get("category") not in (None, "adapt", "ux-adapt"):
        raise ValueError("仅支持独立 Adapt Case，Health 由新证据重新生成")
    if original.get("supplementaryHealth") or original.get("supplementary_health"):
        raise ValueError("不支持旧混合 Health Case，请使用独立 Adapt Case")
    case = {k: deepcopy(v) for k, v in original.items() if k not in RUNTIME_FIELDS}
    reject_historical_paths(case, source)
    return case


def prepare(request, project_root, devices, connected_sns):
    """devices 为当前任务授权清单和实测状态；connected_sns 为本次 HDC 探测结果。"""
    ids = validate_request(request)
    source = Path(request["sourceRun"]).resolve(strict=True)
    project = Path(project_root).resolve(strict=True)
    if source.parent.name != "output" or source.parent.parent.name != ".onemulti" or not source.name.startswith("run-"):
        raise ValueError("sourceRun 必须是工程 .onemulti/output/run-* 目录")
    if source.parent.parent.parent != project:
        raise ValueError("sourceRun 必须属于当前被测工程，不跨工程回归")
    if not isinstance(devices, list) or any(not isinstance(d, dict) for d in devices):
        raise ValueError("授权设备清单必须为 devices 数组")
    cases, provenance = [], []
    for cid in ids:
        path = source / "cases" / cid / "case.json"
        if path.resolve().parent.parent != (source / "cases").resolve() or not path.is_file():
            raise ValueError(f"{cid}: Case 不存在或路径越界")
        # 同时拒绝 cases 目录本身指向 run 外部。
        if not path.resolve().is_relative_to(source):
            raise ValueError(f"{cid}: Case 路径越界")
        raw = path.read_bytes()
        original = json.loads(raw.decode("utf-8-sig"))
        if not isinstance(original, dict):
            raise ValueError(f"{cid}: case.json 必须是对象")
        if original.get("caseId") != cid or original.get("id") != cid:
            raise ValueError(f"{cid}: 目录与 id/caseId 不一致")
        if original.get("healthEvidenceSet") or original.get("category") not in (None, "adapt", "ux-adapt"):
            raise ValueError(f"{cid}: 当前回归入口仅支持 Adapt；Health 由新采证重新生成")
        sn = original.get("device_sn")
        if not isinstance(sn, str) or not sn.strip():
            raise ValueError(f"{cid}: 原 Case 缺少 device_sn，不能自动换设备")
        if sn not in connected_sns:
            raise ValueError(f"{cid}: 原设备 {sn} 未连接，不能自动换设备")
        case = clean_definition(original, source)
        cases.append(case)
        provenance.append(dict(caseId=cid, device_sn=sn, sourceCase=str(path),
                               sourceDefinitionSha256=hashlib.sha256(raw).hexdigest(),
                               removedRuntimeFields=sorted(set(original) & RUNTIME_FIELDS)))
    # 校验授权、锚点、设备状态、实例契约；所有输入有效后才创建新 run。
    build_plan(cases, devices)
    root = Path(create_run(str(project)))
    try:
        for case in cases:
            folder = root / "cases" / case["caseId"]
            folder.mkdir(parents=True)
            write(folder / "case.json", case)
        (root / "devices").mkdir()
        device_path = root / "devices" / "planning-devices.json"
        write(device_path, dict(devices=devices))
        write(root / "regression.json", dict(schema="onemulti.regression/v1", mode="regression",
              sourceRun=str(source), caseIds=ids, cases=provenance))
        write_artifacts(root, device_path)
    except Exception:
        # 仅删除本函数新建的未发布 run，从不清理来源 run。
        expected_parent = (project / ".onemulti" / "output").resolve()
        if root.resolve().parent != expected_parent or root.resolve() == source:
            raise RuntimeError("拒绝清理非本次新建的回归目录")
        shutil.rmtree(root)
        raise
    return root


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, help="回归请求 JSON")
    parser.add_argument("--project-root", required=True, help="当前被测工程")
    parser.add_argument("--devices", required=True, help="任务授权设备及当前实测 loginState 清单")
    parser.add_argument("--hdc", default="hdc", help="HDC 可执行文件")
    args = parser.parse_args()
    try:
        root = prepare(read(args.input), args.project_root, read(args.devices)["devices"], connected_devices(args.hdc))
    except (ValueError, OSError, KeyError, TypeError, subprocess.SubprocessError) as exc:
        print(f"回归准备失败：{exc}", file=sys.stderr)
        return 2
    print(root)
    return 0


if __name__ == "__main__":
    sys.exit(main())
