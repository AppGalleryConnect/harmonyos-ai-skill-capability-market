from contextlib import redirect_stdout
from copy import deepcopy
import io
import json
from pathlib import Path
import tempfile
import sys
import unittest
from unittest.mock import patch

from assets.hypium.new_device_run import prepare, fingerprint, main
from assets.hypium.issue_execution_plan import next_group
from assets.hypium.ux_result_import import validate_result


def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")


class NewDeviceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.project = Path(self.tmp.name)
        self.source = self.project / ".onemulti/output/run-original"
        self.source.mkdir(parents=True)
        self.request = dict(mode="new_device", sourceRun=str(self.source), deviceSns=["new-tri"])
        self.authorized = [dict(sn="new-tri", loginState="anonymous")]
        self.registry = dict(breakpoint_models={"Test XT": dict(deviceType="foldable", foldFamily="trifold",
            productModels=["XT-TEST"], foldControl=dict(full=3), breakpoints={
                "sm": [dict(foldState="folded", orientation="portrait")],
                "md": [dict(foldState="expanded", orientation="portrait")],
                "lg": [dict(foldState="full", orientation="landscape")]})})
        self.design = dict(schema="verification-coverage/v1", issues=[dict(issueId="I1", targets=[
            dict(id=bp, breakpoint=bp, checkKey="CHECK-1", source="verification", sourceForms=["foldable"],
                 requirement="布局无遮挡") for bp in ("sm", "md", "lg")])])
        dump(self.source / "coverage-requirements.json", self.design)
        for bp in ("sm", "md", "lg"):
            c = dict(id=bp, caseId=bp, issueId="I1", page="页面 A", routeId="R-A", form="foldable",
                     device_sn="old-device", pageIdentity=dict(sourcePath="pages/A.ets", state=""),
                     preconditions=dict(startAnchor=dict(type="home", text="首页"), loginState="any"),
                     verifyStates=[dict(id="view", entryTiming="on_page", breakpoint=bp, checkKey="CHECK-1", coverageTargetIds=[bp])],
                     test_steps=[dict(action="observe")], capturePoints=[dict(id="initial")],
                     healthEvidence=dict(page_top=["initial"]),
                     detectionItems=[dict(itemId="ADAPT-1", prompt="布局无遮挡")])
            if bp == "lg":
                c.pop("device_sn")
                c["executionBinding"] = dict(status="unavailable", reason="原设备不支持 lg")
            dump(self.source / "cases" / bp / "case.json", c)
        self.complete("sm")
        self.complete("md")

    def complete(self, cid, root=None, verdict="pass"):
        folder = (root or self.source) / "cases" / cid
        dump(folder / "captures.json", [dict(capture_id="initial", screenshot="view.png", layout_tree="layout.json")])
        (folder / "view.png").write_bytes(b"real image")
        (folder / "layout.json").write_text('{"type":"Column"}')
        dump(folder / "execution-receipt.json", dict(status="executed", capture_count=1))
        result = dict(schema_version="ux-judge.result/v1", case_id=cid, judgment_status="completed",
                      success=verdict != "fail", results=[dict(item_id="ADAPT-1", verdict=verdict, reason="判定理由")],
                      total=1, passed=int(verdict == "pass"), failed=int(verdict == "fail"), skipped=int(verdict == "skip"),
                      blocked=0, tokens=dict(prompt_tokens=10, completion_tokens=1, total_tokens=11))
        validate_result(result, cid)
        dump(folder / "result.json", result)
        if verdict == "fail":
            dump(folder / "ux-judge-result.json", result)
            result["post_judgment_review"] = True
            result["execution_review"] = dict(items=[dict(item_id="ADAPT-1", decision="confirmed_fail",
                reason="已核对真实缺陷", evidence=["view.png"])])
            dump(folder / "result.json", result)

    def run_prepare(self):
        with patch("assets.hypium.device_capabilities.connected_devices", return_value=["new-tri", "unauthorized"]), patch(
                "assets.hypium.device_capabilities.read_identity", return_value=dict(product="Test XT", model="XT-TEST")):
            # probe 的 reader 默认参数在函数定义时绑定，显式包装避免测试触碰真实设备。
            from assets.hypium.device_capabilities import probe
            with patch("assets.hypium.device_capabilities.probe", side_effect=lambda sns, registry:
                       probe(sns, registry, reader=lambda sn: dict(product="Test XT", model="XT-TEST"))):
                return prepare(self.request, self.project, self.authorized, self.registry)

    def cases(self, root):
        return [json.loads(p.read_text(encoding="utf-8")) for p in (root / "cases").glob("*/case.json")]

    def snapshot(self):
        return {str(p.relative_to(self.source)): (p.read_bytes(), p.stat().st_mtime_ns)
                for p in self.source.rglob("*") if p.is_file()}

    def test_new_trifold_only_gets_missing_lg_and_source_is_unchanged(self):
        before = self.snapshot()
        root = self.run_prepare()
        self.assertEqual(before, self.snapshot())
        cases = self.cases(root)
        self.assertEqual(len(cases), 1)
        c = cases[0]
        self.assertEqual(c["device_sn"], "new-tri")
        self.assertNotIn("executionBinding", c)
        self.assertEqual(c["verifyStates"][0]["breakpoint"], "lg")
        self.assertEqual(c["verifyStates"][0]["foldState"], "full")
        self.assertEqual(c["verifyStates"][0]["orientation"], "landscape")
        self.assertEqual(c["detectionItems"], json.loads((self.source / "cases/lg/case.json").read_text(encoding="utf-8"))["detectionItems"])
        self.assertFalse((root / "cases" / c["caseId"] / "captures.json").exists())
        self.assertEqual(next_group(root)["group"]["device_sn"], "new-tri")
        probe = json.loads((root / "coverage-devices.json").read_text(encoding="utf-8"))
        self.assertEqual([d["sn"] for d in probe["devices"]], ["new-tri"])
        registry = json.loads(Path(probe["deviceRegistryPath"]).read_text(encoding="utf-8"))
        self.assertEqual(registry["fold_control"]["per_device"]["new-tri"], dict(full=3))

    def test_skip_missing_evidence_and_unreviewed_fail_do_not_count_as_covered(self):
        for scenario in ("skip", "missing", "unreviewed"):
            with self.subTest(scenario=scenario):
                self.complete("sm", verdict="skip" if scenario == "skip" else "fail" if scenario == "unreviewed" else "pass")
                if scenario == "missing":
                    (self.source / "cases/sm/view.png").unlink()
                if scenario == "unreviewed":
                    result = json.loads((self.source / "cases/sm/result.json").read_text(encoding="utf-8"))
                    result.pop("execution_review")
                    dump(self.source / "cases/sm/result.json", result)
                points = {c["verifyStates"][0]["breakpoint"] for c in self.cases(self.run_prepare())}
                self.assertEqual(points, {"sm", "lg"})

    def test_reviewed_fail_counts_as_tested_not_as_passed(self):
        self.complete("sm", verdict="fail")
        root = self.run_prepare()
        self.assertEqual({c["verifyStates"][0]["breakpoint"] for c in self.cases(root)}, {"lg"})

    def test_accumulate_explicit_supplement_history_and_nothing_new(self):
        first = self.run_prepare()
        cid = self.cases(first)[0]["caseId"]
        self.complete(cid, first)
        self.request["historyRuns"] = [str(first)]
        second = self.run_prepare()
        report = json.loads((second / "new-device.json").read_text(encoding="utf-8"))
        self.assertEqual(report["status"], "no_new_targets")
        self.assertEqual(self.cases(second), [])
        plan = json.loads((second / "execution-plan.json").read_text(encoding="utf-8"))
        self.assertEqual(plan["groups"], [])

    def test_explicit_device_constraint_cannot_be_substituted(self):
        self.design["issues"][0]["targets"][2]["deviceConstraint"] = dict(form="phone")
        dump(self.source / "coverage-requirements.json", self.design)
        root = self.run_prepare()
        c = self.cases(root)[0]
        self.assertNotIn("device_sn", c)
        self.assertEqual(c["executionBinding"]["status"], "unavailable")
        self.assertEqual(json.loads((root / "execution-plan.json").read_text(encoding="utf-8"))["groups"], [])

    def test_unknown_profile_is_explicit_unavailable(self):
        self.registry["breakpoint_models"] = {}
        root = self.run_prepare()
        c = self.cases(root)[0]
        self.assertEqual(c["executionBinding"]["status"], "unavailable")
        report = json.loads((root / "new-device.json").read_text(encoding="utf-8"))
        self.assertEqual(report["probeFailures"][0]["status"], "unmatched")

    def test_missing_template_fails_before_creating_new_run(self):
        (self.source / "cases/lg/case.json").unlink()
        before = list(self.source.parent.iterdir())
        with self.assertRaisesRegex(ValueError, "缺少可复用 Case"):
            self.run_prepare()
        self.assertEqual(list(self.source.parent.iterdir()), before)

    def test_unauthorized_and_offline_devices_are_rejected_before_probe(self):
        with patch("assets.hypium.device_capabilities.probe") as probe:
            self.request["deviceSns"] = ["unauthorized"]
            with self.assertRaises(ValueError):
                self.run_prepare()
            self.request["deviceSns"] = ["new-tri"]
            with patch("assets.hypium.device_capabilities.connected_devices", return_value=[]):
                with self.assertRaises(ValueError):
                    prepare(self.request, self.project, self.authorized, self.registry)
            probe.assert_not_called()

    def test_fingerprint_includes_check_and_constraints_not_position_or_sourceform(self):
        target = self.design["issues"][0]["targets"][0]
        renamed = dict(target, id="other-id", source="other-position", sourceForms=["phone"])
        self.assertEqual(fingerprint("I1", target), fingerprint("I1", renamed))
        for changed in (dict(target, requirement="新检查"), dict(target, orientation="landscape"), dict(target, checkKey="different")):
            self.assertNotEqual(fingerprint("I1", target), fingerprint("I1", changed))

    def test_equivalent_unavailable_sourceforms_merge_on_new_device(self):
        another = deepcopy(self.design["issues"][0]["targets"][2])
        another.update(id="tablet-lg", sourceForms=["tablet"])
        self.design["issues"][0]["targets"].append(another)
        dump(self.source / "coverage-requirements.json", self.design)
        c = json.loads((self.source / "cases/lg/case.json").read_text(encoding="utf-8"))
        c.update(id="tablet-lg", caseId="tablet-lg")
        c["verifyStates"][0]["coverageTargetIds"] = ["tablet-lg"]
        dump(self.source / "cases/tablet-lg/case.json", c)
        cases = self.cases(self.run_prepare())
        self.assertEqual(len(cases), 1)
        self.assertEqual(set(cases[0]["verifyStates"][0]["coverageTargetIds"]), {"lg", "tablet-lg"})

    def test_changed_check_identity_is_not_suppressed_by_old_case(self):
        self.design["issues"][0]["targets"][0]["checkKey"] = "NEW-CHECK"
        dump(self.source / "coverage-requirements.json", self.design)
        points = {c["verifyStates"][0]["breakpoint"] for c in self.cases(self.run_prepare())}
        self.assertEqual(points, {"sm", "lg"})

    def test_incomplete_sequence_retests_both_states_together(self):
        seq = [deepcopy(t) for t in self.design["issues"][0]["targets"][:2]]
        for index, t in enumerate(seq):
            t.update(sequenceId="fold-transition", sequenceOrder=index)
        self.design["issues"][0]["targets"] = seq
        dump(self.source / "coverage-requirements.json", self.design)
        template = json.loads((self.source / "cases/sm/case.json").read_text(encoding="utf-8"))
        template["verifyStates"] = [dict(id=t["id"], entryTiming="on_page", breakpoint=t["breakpoint"],
            sequenceId=t["sequenceId"], sequenceOrder=t["sequenceOrder"], checkKey="CHECK-1", coverageTargetIds=[t["id"]]) for t in seq]
        dump(self.source / "cases/sm/case.json", template)
        # 只给另一个独立旧例提供 sm 的完成证明；整个序列仍不能视作已完成。
        (self.source / "cases/sm/result.json").unlink()
        root = self.run_prepare()
        cases = self.cases(root)
        self.assertEqual(len(cases), 1)
        self.assertEqual([s["breakpoint"] for s in cases[0]["verifyStates"]], ["sm", "md"])

    def test_invalid_request_and_cross_project_history_are_rejected(self):
        before = list(self.source.parent.iterdir())
        for change in (dict(mode="other"), dict(deviceSns=[]), dict(historyRuns="not-a-list"),
                       dict(sourceRun="relative"), dict(extra=True)):
            with self.subTest(change=change), self.assertRaises(ValueError):
                prepare(dict(self.request, **change), self.project, self.authorized, self.registry)
        self.assertEqual(list(self.source.parent.iterdir()), before)

    def test_write_failure_cleans_new_directory_only(self):
        before = self.snapshot()
        with patch("assets.hypium.new_device_run.write_artifacts", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                self.run_prepare()
        self.assertEqual(list(self.source.parent.iterdir()), [self.source])
        self.assertEqual(before, self.snapshot())

    def test_cli_routes_to_real_preparation_and_prints_path_only(self):
        request = self.project / "request.json"
        devices = self.project / "devices.json"
        registry = self.project / "registry.json"
        dump(request, self.request)
        dump(devices, dict(devices=self.authorized))
        dump(registry, self.registry)
        from assets.hypium.device_capabilities import probe
        output = io.StringIO()
        with patch.object(sys, "argv", ["new_device_run.py", "--input", str(request), "--project-root", str(self.project),
                "--devices", str(devices), "--registry", str(registry)]), redirect_stdout(output), patch(
                "assets.hypium.device_capabilities.connected_devices", return_value=["new-tri"]), patch(
                "assets.hypium.device_capabilities.probe", side_effect=lambda sns, reg:
                    probe(sns, reg, reader=lambda sn: dict(product="Test XT", model="XT-TEST"))):
            self.assertEqual(main(), 0)
        self.assertEqual(len(output.getvalue().splitlines()), 1)
        root = Path(output.getvalue().strip())
        self.assertEqual(len(self.cases(root)), 1)


if __name__ == "__main__":
    unittest.main()
