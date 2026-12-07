import io
import json
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from assets.hypium import verification_plan
from assets.hypium.issue_execution_plan import write_artifacts

ISSUES = [
    dict(issueId="I1", page="pages/a.ets", targetForms=["phone"],
         verification=[dict(form="phone", checkId="C1", routeId="R1", check="检查一")]),
    dict(issueId="I2", page="pages/b.ets", targetForms=["phone"],
         verification=[dict(form="phone", checkId="C2", routeId="R2", check="检查二")]),
    dict(issueId="I3", page="pages/c.ets", targetForms=["phone"],
         verification=[dict(form="phone", checkId="C3", routeId="R3", check="检查三")]),
]


def execution_case(cid, page="home", sn="fold-1", login="any", issue="I1"):
    return dict(id=cid, caseId=cid, issueId=issue, page=page,
                routeId="route-" + page, device_sn=sn,
                pageIdentity=dict(sourcePath="pages/" + page + ".ets", state=""),
                preconditions=dict(startAnchor=dict(type="home", text="首页"), loginState=login),
                executionConstraints=dict(sharePageVisit=True, basis="原地切换形态后页面保持，可连续验证"),
                verifyStates=[dict(id="portrait", entryTiming="on_page", orientation="portrait", breakpoint="md")])


class TestInputGateTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.project = Path(tmp.name) / "project"
        self.output = self.project / ".onemulti/output"
        self.run = self.output / "run-x"
        self.run.mkdir(parents=True)
        self.decisions = self.project / ".onemulti/decisions.json"
        self.decisions.write_text(json.dumps(dict(issues=ISSUES), ensure_ascii=False), encoding="utf-8")
        (self.output / "route-map.json").write_text("{}", encoding="utf-8")
        self._serial = 0

    def bind(self, issue_ids=None, schema="onemulti.test-input/v1",
             decisions=".onemulti/decisions.json", route_map=".onemulti/output/route-map.json", raw=None):
        folder = self.run / "workflow-input"
        folder.mkdir(exist_ok=True)
        if raw is not None:
            doc = raw
        else:
            doc = dict(schema_version=schema, issueIds=issue_ids,
                       decisions=decisions, routeMap=route_map)
        (folder / "test-input.json").write_text(
            doc if isinstance(doc, str) else json.dumps(doc, ensure_ascii=False), encoding="utf-8")

    def expand(self, extra=()):
        """以 CLI 语义跑 verification_plan.main()，返回展开结果与 stderr。"""
        self._serial += 1
        target = self.run / "requirements-{}.json".format(self._serial)
        out, err = io.StringIO(), io.StringIO()
        argv = ["verification_plan.py", "--output", str(target), *extra]
        with patch.object(sys, "argv", argv), redirect_stdout(out), redirect_stderr(err):
            verification_plan.main()
        return json.loads(target.read_text(encoding="utf-8")), err.getvalue()

    def expand_error(self, extra=()):
        self._serial += 1
        target = self.run / "requirements-{}.json".format(self._serial)
        out, err = io.StringIO(), io.StringIO()
        argv = ["verification_plan.py", "--output", str(target), *extra]
        with patch.object(sys, "argv", argv), redirect_stdout(out), redirect_stderr(err):
            with self.assertRaises(SystemExit) as caught:
                verification_plan.main()
        return caught.exception.code, err.getvalue()

    def ids(self, result):
        return [i["issueId"] for i in result["issues"]]

    def devices_file(self):
        devices = self.run / "devices.json"
        devices.write_text(json.dumps(dict(devices=[dict(sn="fold-1", loginState="anonymous")])),
                           encoding="utf-8")
        return devices

    def write_case(self, cid, **kwargs):
        folder = self.run / "cases" / cid
        folder.mkdir(parents=True)
        (folder / "case.json").write_text(json.dumps(execution_case(cid, **kwargs), ensure_ascii=False),
                                          encoding="utf-8")

    # ---- verification_plan：探测与范围锁定 ----

    def test_manifest_locks_scope_and_overrides_decisions(self):
        self.bind(["I1", "I2"])
        decoy = self.project / "decoy-decisions.json"
        decoy.write_text(json.dumps(dict(issues=[ISSUES[2]])), encoding="utf-8")
        result, err = self.expand(["--decisions", str(decoy)])
        self.assertEqual(self.ids(result), ["I1", "I2"])
        self.assertIn("忽略 --decisions", err)

    def test_issue_ids_can_only_narrow_manifest_scope(self):
        self.bind(["I1", "I2"])
        result, _ = self.expand(["--decisions", str(self.decisions), "--issue-ids", "I1"])
        self.assertEqual(self.ids(result), ["I1"])

    def test_issue_ids_beyond_manifest_scope_is_error(self):
        self.bind(["I1"])
        code, err = self.expand_error(["--decisions", str(self.decisions),
                                       "--issue-ids", "I1", "I3"])
        self.assertEqual(code, 2)
        self.assertIn("超出 test-input 绑定范围", err)
        self.assertIn("I3", err)

    def test_invalid_manifest_falls_back_to_current_behavior(self):
        variants = [
            ("schema 不认识", lambda: self.bind(raw=dict(schema_version="onemulti.test-input/v9",
                                                          issueIds=["I1"], decisions=".onemulti/decisions.json",
                                                          routeMap=".onemulti/output/route-map.json"))),
            ("issueIds 为空", lambda: self.bind([])),
            ("issueIds 重复", lambda: self.bind(["I1", "I1"])),
            ("decisions 地址失效", lambda: self.bind(["I1"], decisions=".onemulti/missing.json")),
            ("routeMap 地址失效", lambda: self.bind(["I1"], route_map=".onemulti/output/missing.json")),
            ("ID 在 decisions 中找不到", lambda: self.bind(["I1", "NOPE"])),
            ("文件不是 JSON", lambda: self.bind(raw="not-json{")),
        ]
        for label, mutate in variants:
            with self.subTest(label):
                mutate()
                result, err = self.expand(["--decisions", str(self.decisions)])
                self.assertEqual(self.ids(result), ["I1", "I2", "I3"])
                self.assertIn("走现状路", err)

    def test_missing_manifest_keeps_current_behavior(self):
        result, err = self.expand(["--decisions", str(self.decisions)])
        self.assertEqual(self.ids(result), ["I1", "I2", "I3"])
        self.assertEqual(err, "")
        result, _ = self.expand(["--decisions", str(self.decisions), "--issue-ids", "I2", "I3"])
        self.assertEqual(self.ids(result), ["I2", "I3"])

    def test_no_manifest_and_no_decisions_is_error(self):
        code, err = self.expand_error([])
        self.assertEqual(code, 2)
        self.assertIn("未提供 --decisions", err)

    # ---- issue_execution_plan：终检与 02 溯源 ----

    def test_execution_plan_blocks_out_of_scope_cases(self):
        self.bind(["I1"])
        self.write_case("test", issue="I2")
        with self.assertRaisesRegex(ValueError, "超出 test-input 绑定范围"):
            write_artifacts(self.run, self.devices_file())
        self.assertFalse((self.run / ".issue-plan.lock").exists())
        self.assertFalse((self.run / "02-test-cases.json").exists())

    def test_index_records_manifest_provenance(self):
        self.bind(["I1"])
        self.write_case("test", issue="I1")
        write_artifacts(self.run, self.devices_file())
        index = json.loads((self.run / "02-test-cases.json").read_text(encoding="utf-8"))
        self.assertEqual(index["testInput"], {"source": "manifest", "issueIds": ["I1"]})

    def test_index_records_decisions_provenance_without_manifest(self):
        self.write_case("test", issue="I3")
        write_artifacts(self.run, self.devices_file())
        index = json.loads((self.run / "02-test-cases.json").read_text(encoding="utf-8"))
        self.assertEqual(index["testInput"], {"source": "decisions"})


if __name__ == "__main__":
    unittest.main()
