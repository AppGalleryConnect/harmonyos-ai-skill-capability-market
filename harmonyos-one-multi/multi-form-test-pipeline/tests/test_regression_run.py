from contextlib import redirect_stdout, redirect_stderr
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from assets.hypium.regression_run import prepare, connected_devices, main
from assets.hypium.issue_execution_plan import next_group


def definition(cid):
    return dict(id=cid, caseId=cid, issueId="ISSUE-" + cid, page="首页",
                routeId="R-HOME", device_sn="fold-1", category="adapt",
                pageIdentity=dict(sourcePath="pages/Home.ets", state=""),
                preconditions=dict(startAnchor=dict(type="home", text="首页"), loginState="any"),
                verifyStates=[dict(id="md", breakpoint="md", entryTiming="on_page")],
                capturePoints=[dict(id="initial")], healthEvidence=dict(page_top=["initial"]),
                test_steps=[dict(action="observe")],
                detectionItems=[dict(itemId="ADAPT-01", prompt="检查布局")])


class RegressionTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.project = Path(self.tmp.name)
        self.source = self.project / ".onemulti/output/run-history"
        self.source.mkdir(parents=True)
        self.devices = [dict(sn="fold-1", loginState="anonymous")]
        self.request = dict(mode="regression", sourceRun=str(self.source), caseIds=["A"])
        self.add_case("A")
        self.add_case("B")
        (self.source / "config.yaml").write_text("OLD_SECRET", encoding="utf-8")

    def add_case(self, cid, mutate=None):
        c = definition(cid)
        if mutate:
            mutate(c)
        folder = self.source / "cases" / cid
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "case.json").write_text(json.dumps(c), encoding="utf-8")
        for name in ("result.json", "execution-receipt.json", "captures.json", "ux-judge-result.json"):
            (folder / name).write_text('{"status":"passed"}', encoding="utf-8")
        (folder / "screenshots").mkdir(exist_ok=True)
        (folder / "screenshots/old.png").write_bytes(b"old evidence")

    def run_prepare(self):
        return prepare(self.request, self.project, self.devices, {"fold-1"})

    def snapshot(self):
        return {str(p.relative_to(self.source)): (p.read_bytes(), p.stat().st_mtime_ns)
                for p in self.source.rglob("*") if p.is_file()}

    def test_selected_case_is_pending_and_source_is_unchanged(self):
        self.add_case("A", lambda c: c.update(status="passed", groupId="G-OLD", results=[{}],
                                               executionBinding=dict(status="bound")))
        before = self.snapshot()
        root = self.run_prepare()
        self.assertNotEqual(root, self.source)
        self.assertEqual(before, self.snapshot())
        self.assertEqual([p.name for p in (root / "cases").iterdir()], ["A"])
        c = json.loads((root / "cases/A/case.json").read_text(encoding="utf-8"))
        self.assertEqual(c, definition("A"))
        self.assertEqual({p.name for p in (root / "cases/A").iterdir()}, {"case.json", "execution-receipt.json"})
        receipt = json.loads((root / "cases/A/execution-receipt.json").read_text(encoding="utf-8"))
        self.assertEqual(receipt["lifecycle"]["status"], "pending")
        provenance = json.loads((root / "regression.json").read_text(encoding="utf-8"))
        self.assertEqual(provenance["caseIds"], ["A"])
        self.assertEqual(provenance["cases"][0]["device_sn"], "fold-1")
        self.assertIn("results", provenance["cases"][0]["removedRuntimeFields"])
        self.assertFalse((root / "config.yaml").exists() and "OLD_SECRET" in (root / "config.yaml").read_text())
        self.assertEqual(next_group(root)["group"]["caseIds"], ["A"])

    def test_multiple_cases_deduplicate_and_reuse_grouping(self):
        self.request["caseIds"] = ["B", "A", "B"]
        root = self.run_prepare()
        plan = json.loads((root / "execution-plan.json").read_text(encoding="utf-8"))
        self.assertEqual(len(plan["groups"]), 1)
        self.assertEqual(plan["groups"][0]["caseIds"], ["A", "B"])
        self.assertEqual(len(plan["groups"][0]["executionUnits"]), 1)
        second = self.run_prepare()
        self.assertNotEqual(root, second)

    def test_invalid_requests_do_not_create_runs(self):
        for update in (dict(caseIds=[]), dict(caseIds=["../A"]), dict(caseIds=["missing"]),
                       dict(mode="other"), dict(sourceRun="relative"), dict(deviceMap={})):
            with self.subTest(update=update):
                request = dict(self.request, **update)
                with self.assertRaises((ValueError, FileNotFoundError)):
                    prepare(request, self.project, self.devices, {"fold-1"})
                self.assertEqual(list(self.source.parent.iterdir()), [self.source])

    def test_disconnected_and_unauthorized_device_are_not_replaced(self):
        for devices, connected in ((self.devices, {"other"}), ([dict(sn="other", loginState="anonymous")], {"fold-1"})):
            with self.assertRaises(ValueError):
                prepare(self.request, self.project, devices, connected)
        self.assertEqual(list(self.source.parent.iterdir()), [self.source])

    def test_health_missing_sn_bad_anchor_and_old_paths_are_rejected(self):
        for mutate in (lambda c: c.update(healthEvidenceSet={"schema": "onemulti.health-evidence/v1"}),
                       lambda c: c.pop("device_sn"),
                       lambda c: c["preconditions"].update(startAnchor={}),
                       lambda c: c.update(supplementaryHealth={"schema": "old"}),
                       lambda c: c.update(capturePoints=[dict(id="x", path=str(self.source / "old.png"))])):
            self.add_case("A", mutate)
            with self.assertRaises(ValueError):
                self.run_prepare()
            self.assertEqual(list(self.source.parent.iterdir()), [self.source])

    def test_publication_failure_removes_only_new_run(self):
        before = self.snapshot()
        with patch("assets.hypium.regression_run.write_artifacts", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                self.run_prepare()
        self.assertEqual(list(self.source.parent.iterdir()), [self.source])
        self.assertEqual(before, self.snapshot())

    def test_hdc_probe_is_checked(self):
        with patch("assets.hypium.regression_run.subprocess.run") as run:
            run.return_value = subprocess.CompletedProcess([], 0, "fold-1\nother\n", "")
            self.assertEqual(connected_devices(), {"fold-1", "other"})
            run.return_value = subprocess.CompletedProcess([], 1, "", "failed")
            with self.assertRaises(ValueError):
                connected_devices()

    def test_cross_project_and_bad_definition_id_are_rejected(self):
        with tempfile.TemporaryDirectory() as other:
            with self.assertRaises(ValueError):
                prepare(self.request, other, self.devices, {"fold-1"})
        self.add_case("A", lambda c: c.update(id="wrong"))
        with self.assertRaises(ValueError):
            self.run_prepare()

    def test_cli_parses_request_probes_hdc_and_publishes_path_only(self):
        request_path, devices_path = self.project / "request.json", self.project / "devices.json"
        request_path.write_text(json.dumps(self.request), encoding="utf-8")
        devices_path.write_text(json.dumps(dict(devices=self.devices)), encoding="utf-8")
        args = ["regression_run.py", "--input", str(request_path), "--project-root", str(self.project),
                "--devices", str(devices_path), "--hdc", "custom-hdc"]
        output = io.StringIO()
        with patch.object(sys, "argv", args), redirect_stdout(output), patch(
                "assets.hypium.regression_run.subprocess.run",
                return_value=subprocess.CompletedProcess([], 0, "fold-1\n", "")) as probe:
            self.assertEqual(main(), 0)
        self.assertEqual(probe.call_args.args[0], ["custom-hdc", "list", "targets"])
        root = Path(output.getvalue().strip())
        self.assertTrue((root / "execution-plan.json").is_file())
        self.assertEqual(len(output.getvalue().splitlines()), 1)
        errors = io.StringIO()
        with patch.object(sys, "argv", args), redirect_stderr(errors), patch(
                "assets.hypium.regression_run.connected_devices", side_effect=subprocess.TimeoutExpired("hdc", 20)):
            self.assertEqual(main(), 2)
        self.assertIn("回归准备失败", errors.getvalue())

    def test_symlink_cannot_read_an_outside_definition(self):
        with tempfile.TemporaryDirectory() as outside:
            target = Path(outside) / "case.json"
            target.write_text(json.dumps(definition("A")), encoding="utf-8")
            path = self.source / "cases/A/case.json"
            path.unlink()
            try:
                path.symlink_to(target)
            except OSError:
                self.skipTest("当前环境不允许创建符号链接")
            with self.assertRaises(ValueError):
                self.run_prepare()


if __name__ == "__main__":
    unittest.main()
