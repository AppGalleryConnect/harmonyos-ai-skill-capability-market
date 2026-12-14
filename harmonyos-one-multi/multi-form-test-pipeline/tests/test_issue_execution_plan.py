import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from assets.hypium.issue_execution_plan import build_plan, write_artifacts, next_group


def case(cid, page="home", sn="fold-1", login="any"):
    return dict(id=cid, caseId=cid, issueId="ISSUE-" + cid, page=page,
                routeId="route-" + page, device_sn=sn,
                pageIdentity=dict(sourcePath="pages/"+page+".ets", state=""),
                preconditions=dict(startAnchor=dict(type="home", text="首页"), loginState=login),
                executionConstraints=dict(sharePageVisit=True, basis="原地切换形态后页面保持，可连续验证"),
                verifyStates=[dict(id="portrait", entryTiming="on_page", orientation="portrait", breakpoint="md")])


class IssuePlanTests(unittest.TestCase):
    devices = [dict(sn="fold-1", loginState="anonymous"), dict(sn="pad-1", loginState="loggedIn")]

    def test_home_container_and_content_merge_without_changing_cases(self):
        cases = [case("main"), case("search", "search"), case("home")]
        cases[0]["page"] = "MainEntry"
        cases[0]["routeId"] = "R-MAIN"
        cases[2]["page"] = "HomePage"
        before = copy.deepcopy(cases)
        plan = build_plan(cases, self.devices)
        self.assertEqual([g["caseIds"] for g in plan["groups"]], [["main", "home"], ["search"]])
        self.assertEqual(plan["groups"][0]["routeIds"], ["R-MAIN", "route-home"])
        self.assertEqual(cases, before)
        self.assertEqual([c["caseId"] for c in plan["cases"]], ["main", "search", "home"])

    def test_no_merge_across_pages_devices_login_data_or_anchor(self):
        cases = [case("one"), case("page", "privacy"), case("device", sn="pad-1"),
                 case("login", login="anonymous"), case("data"), case("anchor")]
        cases[4]["businessPreconditions"] = {"query": "food", "minimumCount": 3}
        cases[5]["preconditions"]["startAnchor"]["text"] = "另一个首页态"
        self.assertEqual(len(build_plan(cases, self.devices)["groups"]), 3)

    def test_same_outer_route_does_not_merge_different_tab_states(self):
        question, topic = case("question", "community/question"), case("topic", "community/topic")
        question["page"] = topic["page"] = "社区"
        question["routeId"] = topic["routeId"] = "R-COMMUNITY"
        self.assertEqual(len(build_plan([question, topic], self.devices)["groups"]), 2)

    def test_unknown_state_cannot_be_claimed_observed(self):
        plan = build_plan([case("one")], [dict(sn="fold-1", loginState="unknown")])
        self.assertTrue(plan["requires_state_observation"])

    def test_keep_state_sequence_and_isolate_navigation_state(self):
        c = case("sequence")
        c["verifyStates"] += [dict(id="wide", entryTiming="on_page", breakpoint="lg")]
        plan = build_plan([c], self.devices)
        self.assertEqual([x["stateId"] for x in plan["groups"][0]["checks"]], ["portrait", "wide"])
        c["verifyStates"][0]["entryTiming"] = "before_navigation"
        plan = build_plan([c, case("other")], self.devices)
        self.assertEqual(len(plan["groups"]), 2)
        self.assertTrue(plan["groups"][0]["checks"][0]["restartBeforeNavigation"])
        c = case("destructive")
        c["executionConstraints"]["isolated"] = True
        self.assertEqual(len(build_plan([c, case("other")], self.devices)["groups"]), 2)

    def test_current_state_first_and_onboarding_last(self):
        cases = [case("intro", login="anonymous"), case("logged", login="loggedIn"), case("any")]
        cases[0]["preconditions"]["startAnchor"] = dict(type="onboarding", text="隐私协议")
        plan = build_plan(cases, self.devices)
        self.assertEqual([g["caseIds"] for g in plan["groups"]], [["any"], ["logged"], ["intro"]])
        self.assertEqual(plan["groups"][1]["preconditions"]["loginState"], "loggedIn")

    def test_missing_device_is_explicit_not_silently_excluded(self):
        c = case("missing")
        del c["device_sn"]
        with self.assertRaises(ValueError):
            build_plan([c], self.devices)
        c["executionBinding"] = dict(status="unavailable", reason="未接入授权平板")
        plan = build_plan([c], self.devices)
        self.assertEqual(plan["groups"], [])
        self.assertEqual(plan["cases"][0]["status"], "unavailable")

    def test_invalid_definitions_fail_not_guessed(self):
        mutations = [lambda c: c.update(device_sn="other"), lambda c: c.pop("pageIdentity"),
                     lambda c: c["pageIdentity"].pop("sourcePath"), lambda c: c.update(id="wrong"),
                     lambda c: c.update(caseId="../escape", id="../escape"),
                     lambda c: c["preconditions"].update(loginState="unknown"),
                     lambda c: c.update(verifyStates=[]),
                     lambda c: c["verifyStates"].append(copy.deepcopy(c["verifyStates"][0])),
                     lambda c: c["pageIdentity"].update(state=[])]
        for mutate in mutations:
            c = case("bad")
            mutate(c)
            with self.subTest(case=c), self.assertRaises(ValueError):
                build_plan([c], self.devices)
        with self.assertRaises(ValueError):
            build_plan([case("dup"), case("dup")], self.devices)

    def test_cli_output_and_no_overwrite(self):
        script = Path(__file__).resolve().parents[1] / "assets/hypium/issue_execution_plan.py"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / ".onemulti/output/run-test"
            folder = root / "cases" / "test"
            folder.mkdir(parents=True)
            (folder / "case.json").write_text(json.dumps(case("test")), encoding="utf-8")
            devices = root / "devices.json"
            devices.write_text(json.dumps(dict(devices=self.devices)), encoding="utf-8")
            cmd = [sys.executable, str(script), "--run-dir", str(root), "--devices", str(devices)]
            first = subprocess.run(cmd, capture_output=True)
            self.assertEqual(first.returncode, 0, first.stderr)
            index = json.loads((root / "02-test-cases.json").read_text(encoding="utf-8"))
            self.assertEqual(index["adaptTestCases"], [case("test")])
            self.assertEqual(index["uxHealthTestCases"], [])
            output = (root / "execution-plan.json").read_bytes()
            self.assertEqual(subprocess.run(cmd, capture_output=True).returncode, 2)
            self.assertEqual((root / "execution-plan.json").read_bytes(), output)

    def test_cli_rejects_project_root_output_for_all_modes(self):
        script = Path(__file__).resolve().parents[1] / "assets/hypium/issue_execution_plan.py"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "output/run-wrong"
            root.mkdir(parents=True)
            for mode in ([], ["--refresh-index"], ["--next-group"], ["--check-group", "G001"]):
                result = subprocess.run([sys.executable, str(script), "--run-dir", str(root), *mode],
                                        capture_output=True, encoding="utf-8", errors="replace")
                self.assertEqual(result.returncode, 2)
                self.assertIn(".onemulti/output/run-", result.stderr)
            self.assertEqual(list(root.iterdir()), [])

    def test_new_run_creates_expected_project_directory(self):
        script = Path(__file__).resolve().parents[1] / "assets/hypium/new_run.py"
        with tempfile.TemporaryDirectory() as tmp:
            project = Path(tmp) / "project"
            project.mkdir()
            result = subprocess.run([sys.executable, str(script), "--project-root", str(project)],
                                    capture_output=True, encoding="utf-8", errors="replace")
            self.assertEqual(result.returncode, 0, result.stderr)
            run = Path(result.stdout.strip())
            self.assertEqual(run.parent, project / ".onemulti/output")
            self.assertTrue(run.is_dir())
            self.assertFalse((project / "output").exists())

    def workspace(self, root):
        folder = root / "cases" / "test"
        folder.mkdir(parents=True)
        (folder / "case.json").write_text(json.dumps(case("test")), encoding="utf-8")
        devices = root / "devices.json"
        devices.write_text(json.dumps(dict(devices=self.devices)), encoding="utf-8")
        return devices

    def test_adapt_refresh_preserves_plan_bytes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_artifacts(root, self.workspace(root))
            plan_path = root / "execution-plan.json"
            previous, mtime = plan_path.read_bytes(), plan_path.stat().st_mtime_ns
            first, _ = write_artifacts(root, refresh_index=True)
            second, _ = write_artifacts(root, refresh_index=True)
            self.assertEqual(first, second)
            self.assertEqual(first["uxHealthTestCases"], [])
            self.assertEqual(len(first["adaptTestCases"]), 1)
            self.assertEqual(plan_path.read_bytes(), previous)
            self.assertEqual(plan_path.stat().st_mtime_ns, mtime)

    def test_refresh_rejects_changed_adapt_and_preserves_outputs(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_artifacts(root, self.workspace(root))
            old = {name: (root / name).read_bytes() for name in ("execution-plan.json", "02-test-cases.json")}
            c = case("test", sn="pad-1")
            (root / "cases/test/case.json").write_text(json.dumps(c), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Adapt"):
                write_artifacts(root, refresh_index=True)
            for name, content in old.items():
                self.assertEqual((root / name).read_bytes(), content)

    def test_validation_failure_writes_neither_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            devices = self.workspace(root)
            (root / "cases/test/case.json").write_text(json.dumps(case("test", sn="unauthorized")), encoding="utf-8")
            with self.assertRaises(ValueError):
                write_artifacts(root, devices)
            self.assertFalse((root / "execution-plan.json").exists())
            self.assertFalse((root / "02-test-cases.json").exists())
            self.assertFalse((root / ".issue-plan.lock").exists())

    def test_plan_write_failure_rolls_back_index_and_cleans_lock(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            devices = self.workspace(root)
            old = b'{"suite":"previous"}'
            (root / "02-test-cases.json").write_bytes(old)
            import os
            replace = os.replace
            def fail_plan(source, target):
                if Path(target).name == "execution-plan.json":
                    raise PermissionError("simulated locked plan")
                return replace(source, target)
            with patch("assets.hypium.issue_execution_plan.os.replace", side_effect=fail_plan):
                with self.assertRaises(PermissionError):
                    write_artifacts(root, devices)
            self.assertEqual((root / "02-test-cases.json").read_bytes(), old)
            self.assertFalse((root / "execution-plan.json").exists())
            self.assertFalse((root / ".issue-plan.lock").exists())
            self.assertEqual(list(root.glob(".issue-plan-*.tmp")), [])

    def test_exclusive_lock_does_not_remove_other_writer_lock(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            devices = self.workspace(root)
            (root / ".issue-plan.lock").write_text("other writer", encoding="utf-8")
            with self.assertRaises(FileExistsError):
                write_artifacts(root, devices)
            self.assertEqual((root / ".issue-plan.lock").read_text(encoding="utf-8"), "other writer")

    def judge(self, root, cid, item="check"):
        folder = root / "cases" / cid
        (folder / "execution-receipt.json").write_text('{"status":"executed"}', encoding="utf-8")
        result = dict(schema_version="ux-judge.result/v1", case_id=cid, judgment_status="completed",
                      results=[dict(item_id=item, verdict="pass", reason="真实证据")], success=True,
                      total=1, passed=1, failed=0, skipped=0, blocked=0,
                      tokens=dict(prompt_tokens=10, completion_tokens=2, total_tokens=12))
        (folder / "result.json").write_text(json.dumps(result), encoding="utf-8")

    def group_workspace(self, root):
        devices = self.workspace(root)
        c = case("test")
        c["detectionItems"] = ["check"]
        (root / "cases/test/case.json").write_text(json.dumps(c), encoding="utf-8")
        other = root / "cases/zzz"
        other.mkdir()
        c = case("zzz", "search")
        c["detectionItems"] = ["check"]
        (other / "case.json").write_text(json.dumps(c), encoding="utf-8")
        write_artifacts(root, devices)

    def test_gate_refuses_collect_all_then_judge_and_advances_only_after_result(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.group_workspace(root)
            self.assertEqual(next_group(root)["group"]["id"], "G001")
            folder = root / "cases/test"
            (folder / "execution-receipt.json").write_text('{"status":"executed"}', encoding="utf-8")
            (folder / "result.json").write_text('{"execution_status":"executed"}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "尚未闭环"):
                next_group(root, "G002")
            self.judge(root, "test")
            self.assertEqual(next_group(root, "G002")["group"]["id"], "G002")
            self.judge(root, "zzz")
            self.assertEqual(next_group(root)["status"], "completed")

    def test_gate_rejects_incomplete_items_and_accepts_explicit_execution_failure(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.group_workspace(root)
            self.judge(root, "test", item="wrong-check")
            self.assertEqual(next_group(root)["group"]["id"], "G001")
            folder = root / "cases/test"
            (folder / "execution-receipt.json").write_text('{"status":"failed","reason":"路由不可达"}', encoding="utf-8")
            (folder / "result.json").write_text('{"exec_result":{"execution_status":"error","reason":"路由不可达"}}', encoding="utf-8")
            self.assertEqual(next_group(root)["group"]["id"], "G002")

    def test_health_case_is_rejected_by_plan_and_group_gate(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.group_workspace(root)
            folder = root / "cases/home--health-md"
            folder.mkdir()
            h = dict(id=folder.name, caseId=folder.name, page="首页", category="ux-health",
                     device_sn="fold-1", issueId="ISSUE-health")
            (folder / "case.json").write_text(json.dumps(h), encoding="utf-8")
            for operation in (lambda: next_group(root), lambda: write_artifacts(root, refresh_index=True)):
                with self.assertRaisesRegex(ValueError, "仅支持 Adapt"):
                    operation()

    def test_ux_fail_needs_review_but_does_not_need_repeated_model_calls(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.group_workspace(root)
            self.judge(root, "test")
            folder = root / "cases/test"
            result_path = folder / "result.json"
            data = json.loads(result_path.read_text(encoding="utf-8"))
            data.update(success=False, passed=0, failed=1)
            data["results"][0]["verdict"] = "fail"
            result_path.write_text(json.dumps(data), encoding="utf-8")
            self.assertEqual(next_group(root)["group"]["id"], "G001")

            (folder / "captures.json").write_text("[]", encoding="utf-8")
            data["execution_review"] = {"items": [dict(item_id="check", decision="confirmed_fail",
                                                       reason="页面、形态和数据均符合检查要求，保留问题",
                                                       evidence=["captures.json"])]}
            result_path.write_text(json.dumps(data), encoding="utf-8")
            self.assertEqual(next_group(root)["group"]["id"], "G002")
            self.assertEqual(data["results"][0]["verdict"], "fail")
            data["execution_review"]["items"][0]["evidence"] = ["../other/captures.json"]
            result_path.write_text(json.dumps(data), encoding="utf-8")
            self.assertEqual(next_group(root)["group"]["id"], "G001")

    def test_confirmed_data_shortage_can_skip_without_erasing_original_failure(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.group_workspace(root)
            self.judge(root, "test")
            folder = root / "cases/test"
            target = folder / "result.json"
            raw = json.loads(target.read_text(encoding="utf-8"))
            raw.update(success=False, passed=0, failed=1)
            raw["results"][0]["verdict"] = "fail"
            raw_bytes = json.dumps(raw).encode("utf-8")
            (folder / "ux-judge-result.json").write_bytes(raw_bytes)
            reviewed = dict(case_id="test", post_judgment_review=True,
                            execution_status="not_executed_gated", skip_reason="test_data_insufficient",
                            reason="验证3列需要3条，数据源确认只有1条", total=1, passed=0, failed=0, skipped=1,
                            results=[dict(item_id="check", verdict="skip", reason="数据不足")], tokens=raw["tokens"])
            (folder / "execution-receipt.json").write_text('{"status":"skipped","reason":"数据不足"}', encoding="utf-8")
            target.write_text(json.dumps(reviewed), encoding="utf-8")
            self.assertEqual(next_group(root)["group"]["id"], "G001")
            reviewed["execution_review"] = {"items": [dict(item_id="check", decision="data_insufficient",
                reason="数据确实不足", requiredCondition="至少3条", observedCondition="数据源仅1条",
                excludedAlternatives="确认加载结束、目标页正确，排除隐藏及视口外",
                evidence=["ux-judge-result.json"])]}
            target.write_text(json.dumps(reviewed), encoding="utf-8")
            self.assertEqual(next_group(root)["group"]["id"], "G002")
            self.assertEqual((folder / "ux-judge-result.json").read_bytes(), raw_bytes)



if __name__ == "__main__":
    unittest.main()
