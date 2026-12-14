#!/usr/bin/env python3
"""按需运行账本读写、报告渲染两项冒烟；不执行设备、模型或历史兼容矩阵。"""
from __future__ import annotations

import argparse
from pathlib import Path
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from onemulti.ledger import validate_ledger, verification_status
from onemulti.reporting import batch_model, render
from onemulti.test_backend import read_json, write_json


def fixture() -> dict:
    page = "entry/src/main/ets/pages/Index.ets"
    return {
        "schemaVersion": 3,
        "task": {"taskId": "workflow-smoke", "scope": [page], "targetForms": ["tablet"],
                 "confirmationMode": "batch", "routeMap": "output/route-map.json",
                 "status": "executing", "currentBatch": "B01"},
        "decisions": [],
        "batches": [{"batchId": "B01", "pages": [page], "dependencies": [], "predecessors": [],
                     "domains": ["size-layout"], "risk": "low", "status": "executing",
                     "specConfirmed": True, "testConclusion": "not_run", "testBackend": "builtin"}],
        "issues": [{"issueId": "B01-UI-001", "batchId": "B01", "page": page,
                    "domain": "size-layout", "targetForms": ["tablet"], "source": "task_analysis",
                    "problem": "按钮被截断", "rootCause": "固定宽度", "proposal": "使用父容器约束",
                    "plannedFiles": [page], "changedFiles": [page], "changeStatus": "modified",
                    "changeSummary": "已移除固定宽度",
                    "verification": [{"form": "tablet", "checkId": "layout",
                                          "routeId": "R-B01", "check": "按钮完整可见",
                                          "status": "not_verified", "reason": "尚未执行"}]}],
    }


def check_ledger() -> None:
    ledger = fixture()
    assert not validate_ledger(ledger), validate_ledger(ledger)
    issue = ledger["issues"][0]
    assert verification_status(issue) == "not_verified"
    for status in ("passed", "failed", "not_verified", "not_applicable"):
        issue["verification"][0].update(status=status, reason=None if status == "passed" else "冒烟检查")
        assert not validate_ledger(ledger), validate_ledger(ledger)
        assert verification_status(issue) == status
    with tempfile.TemporaryDirectory(prefix="workflow-smoke-") as temp:
        path = Path(temp) / "decisions.json"
        write_json(path, ledger)
        assert read_json(path) == ledger


def check_report() -> None:
    ledger = fixture()
    ledger["issues"][0]["verification"][0].update(status="not_verified", reason="未执行设备测试")
    index = {"schemaVersion": 3, "taskId": ledger["task"]["taskId"], "entries": []}
    with tempfile.TemporaryDirectory(prefix="workflow-smoke-") as temp:
        model = batch_model(ledger, index, Path(temp), "B01")
        html = render((ROOT / "assets/report/report-template.html").read_text(encoding="utf-8"), model)
        assert html and "按钮被截断" in html
        assert model["conclusion"] != "passed", "没有验证结果不得显示通过"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", nargs="+", choices=("ledger", "report"), help="只运行指定冒烟")
    args = parser.parse_args()
    started = time.perf_counter()
    failed = 0
    for name, check in (("ledger", check_ledger), ("report", check_report)):
        if args.only and name not in args.only:
            continue
        try:
            check()
            print(f"PASS {name}")
        except Exception as error:
            failed += 1
            print(f"FAIL {name}: {error}")
    print(f"耗时 {time.perf_counter() - started:.2f} 秒")
    return int(bool(failed))


if __name__ == "__main__":
    raise SystemExit(main())
