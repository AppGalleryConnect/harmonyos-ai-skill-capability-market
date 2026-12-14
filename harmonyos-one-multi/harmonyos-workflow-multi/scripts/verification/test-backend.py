#!/usr/bin/env python3
"""读取外部测试结果并回写 Workflow；不执行测试或改写测试目录。"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
import signal
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from onemulti.ledger import validate_ledger
from onemulti.test_backend import (BackendError, active_runs, backend, begin,
                                   read_json, report_projection, write_json)
from onemulti.pipeline_sync import sync_batch, sync_project


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("status", "begin", "read", "collect", "watch"))
    parser.add_argument("project", nargs="?", default=".")
    parser.add_argument("--run-dir", type=Path, help="实际返回的结果目录；read 可直接读取，无需先 begin")
    parser.add_argument("--round", type=int, help="实际修复轮次；首次默认 1")
    parser.add_argument("--repair-summary", help="本轮实际代码修复说明，供 pipeline read/begin 使用")
    parser.add_argument("--finished", action="store_true", help="确认本轮外部执行与报告刷新已结束，仅 collect 使用")
    parser.add_argument("--interrupted", action="store_true", help="记录已中断并读取已有结果，供 read/collect 使用")
    parser.add_argument("--resume", action="store_true", help="恢复同一结果目录的读取，供 read/collect 使用")
    parser.add_argument("--interval", type=float, default=5, help="watch 同步间隔秒数，默认 5")
    args = parser.parse_args()
    om = Path(args.project).resolve() / ".onemulti"
    try:
        if args.interval < 1 or sum((args.finished, args.interrupted, args.resume)) > 1:
            raise BackendError("同步间隔至少1秒；finished/interrupted 不能同时使用")
        if args.interrupted and args.action not in {"read", "collect"}:
            raise BackendError("--interrupted 只用于 read/collect")
        if args.resume and args.action not in {"read", "collect"}:
            raise BackendError("--resume 只用于 read/collect")
        if args.action == "watch":
            watch(om, args.interval)
            return 0
        existing = read_json(om / "decisions.json") if (om / "decisions.json").is_file() else {}
        selected = backend(om, existing) if existing.get("task") else backend(om)
        if args.action == "status":
            notes = []
            if (om / "decisions.json").is_file():
                existing = read_json(om / "decisions.json")
                if existing.get("task"):
                    notes = sync_project(om)
                    selected = backend(om, existing)
            print(json.dumps({"testBackend": selected, "config": str(om / "verification-config.json"),
                              "reference": f"references/verification-{'pipeline' if selected == 'pipeline' else 'builtin'}.md",
                              "syncWarnings": notes}, ensure_ascii=False))
            return 0
        ledger_path, index_path = om / "decisions.json", om / "evidence" / "index.json"
        ledger, index = read_json(ledger_path), read_json(index_path)
        errors = validate_ledger(ledger)
        if errors or index.get("taskId") != ledger["task"]["taskId"]:
            raise BackendError("账本无效或 evidence 不属于本任务: " + "; ".join(errors))
        if args.finished and args.action != "collect":
            raise BackendError("--finished 只用于 collect")
        if args.run_dir and args.action not in {"begin", "read"}:
            raise BackendError("--run-dir 只用于 read/begin")
        if args.repair_summary is not None and args.action not in {"begin", "read"}:
            raise BackendError("--repair-summary 只用于 read/begin")
        bid = ledger["task"]["currentBatch"]
        selected = backend(om, ledger, bid)
        if args.action == "begin":
            record = begin(om, ledger, index, args.round if args.round is not None else 1,
                           args.run_dir, args.repair_summary)
            if selected == "builtin":
                for issue in ledger["issues"]:
                    if issue["batchId"] == bid and issue["changeStatus"] == "modified":
                        for check in issue["verification"]:
                            check.update(status="not_verified", reason="原有测试待执行")
            else:
                sync_batch(om, ledger, index, bid)
            persist(ledger_path, index_path, ledger, index)
            print(json.dumps(record["data"], ensure_ascii=False))
            return 0
        records = active_runs(index, bid)
        if args.action == "read" and args.run_dir is not None:
            if selected != "pipeline":
                raise BackendError("--run-dir 仅用于读取 pipeline 结果")
            root = args.run_dir.resolve()
            if not root.is_dir() or not root.is_relative_to((om / "output").resolve()):
                raise BackendError("结果目录必须是 .onemulti/output 下已有的目录")
            relative = root.relative_to(om.resolve()).as_posix()
            existing = next((e for e in index["entries"] if e["type"] == "test_run"
                             and e.get("data", {}).get("runDir") == relative), None)
            if existing is None:
                round_number = args.round if args.round is not None else (
                    records[-1]["round"] + bool(args.repair_summary)
                    if records and records[-1]["data"]["backend"] == "pipeline" else 1)
                # Retain source provenance in Workflow only, during result reading.
                begin(om, ledger, index, round_number, root, args.repair_summary)
                records = active_runs(index, bid)
            elif not records or existing is not records[-1]:
                raise BackendError("结果目录已用于其他批次或历史轮次，请读取本次调用返回的目录")
            elif (args.round is not None and args.round != existing["round"]) or (
                args.repair_summary is not None and args.repair_summary != existing["data"].get("repairSummary")):
                raise BackendError("同一结果目录不能改写修复轮次或修复说明")
            # Explicit reads refresh changed source files; legacy collect stays supported.
            for name in ("reportDigest", "casesDigest", "localDigest"):
                records[-1]["data"].pop(name, None)
        if selected != "pipeline" or not records or records[-1]["data"]["backend"] != "pipeline":
            raise BackendError("当前批次没有测试结果，请用 read --run-dir 提供本次实际结果目录")
        if args.action == "collect" and args.finished:
            records[-1]["data"]["finished"] = True
            for name in ("reportDigest", "mapDigest", "casesDigest", "localDigest"):
                records[-1]["data"].pop(name, None)
        if args.interrupted or args.resume:
            records[-1]["data"]["finished"] = False
        # Streaming reports may change after an earlier collect; only finalized
        # runs are sealed. Interrupted runs remain resumable.
        if not records[-1]["data"].get("finished"):
            for name in ("reportDigest", "casesDigest", "localDigest"):
                records[-1]["data"].pop(name, None)
        sync_warnings = sync_batch(om, ledger, index, bid, interrupted=args.interrupted, resume=args.resume)
        _, _, info = report_projection(om, ledger, index)
        current = info[bid]
        if args.action == "collect":
            latest = current["runs"][-1]
            for entry in index["entries"]:
                if entry["evidenceId"] == records[-1]["evidenceId"]:
                    for name in ("reportDigest", "casesDigest", "localDigest"):
                        if args.finished and name in latest:
                            entry["data"][name] = latest[name]
        persist(ledger_path, index_path, ledger, index)
        latest_results = current["runs"][-1]["results"]
        print(json.dumps({"batchId": bid, **current,
                          "counts": {s: sum(r["status"] == s for r in latest_results)
                                     for s in ("passed", "failed", "not_verified", "not_applicable")},
                          "syncWarnings": sync_warnings, "written": True}, ensure_ascii=False))
        return 0
    except (BackendError, OSError, KeyError, TypeError, ValueError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 2


def watch(om: Path, interval: float) -> None:
    """Run alongside the external executor; graceful stop makes one last sync.

    SIGKILL/host loss cannot run cleanup. status/read/report recover from files.
    """
    stopped = False
    def stop(signum, frame):
        nonlocal stopped
        stopped = True
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    bid = read_json(om / "decisions.json")["task"]["currentBatch"]
    records = active_runs(read_json(om / "evidence/index.json"), bid)
    if not records or records[-1]["data"]["backend"] != "pipeline":
        raise BackendError("watch 需要当前批已绑定 pipeline run")
    last = None
    while not stopped:
        notes = sync_project(om, [bid])
        ledger = read_json(om / "decisions.json")
        index = read_json(om / "evidence/index.json")
        _, _, info = report_projection(om, ledger, index)
        run = (info.get(bid, {}).get("runs") or [{}])[-1]
        view = [{"issueId": i["issueId"], "verification": i["verification"]}
                for i in ledger["issues"] if i["batchId"] == bid]
        message = json.dumps({"batchId": bid, "progress": view, "finished": run.get("finished", False),
                              "interrupted": run.get("interrupted", False), "syncWarnings": notes}, ensure_ascii=False)
        if message != last:
            print(message, flush=True)
            last = message
        if run.get("finished") or run.get("interrupted"):
            return
        time.sleep(interval)
    sync_project(om, [bid], interrupted=True)


def persist(ledger_path: Path, index_path: Path, ledger: dict, index: dict) -> None:
    """Validate before replacing either file; roll back both on a write failure."""
    from onemulti.reporting import validate_evidence
    errors = validate_ledger(ledger)
    if errors:
        raise BackendError("; ".join(errors))
    validate_evidence(index, ledger, ledger_path.parent)
    previous_ledger, previous_index = read_json(ledger_path), read_json(index_path)
    try:
        write_json(index_path, index)
        write_json(ledger_path, ledger)
    except OSError:
        write_json(index_path, previous_index)
        write_json(ledger_path, previous_ledger)
        raise


if __name__ == "__main__":
    raise SystemExit(main())
