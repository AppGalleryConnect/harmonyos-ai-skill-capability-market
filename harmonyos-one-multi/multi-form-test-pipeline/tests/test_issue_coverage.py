import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from assets.hypium.issue_coverage import allocate, validate_cases


def target(tid, bp="sm", **kw):
    return dict(id=tid, breakpoint=bp, source="issues[0].verification", requirement="验证布局", **kw)


def device(sn, form, points):
    return dict(sn=sn, form=form, states=[dict(breakpoint=bp, orientation=o, basis="设备资料及现场探测") for bp,o in points])

class CoverageTests(unittest.TestCase):
    def setUp(self):
        self.phone=device("phone", "phone", [("sm","portrait")])
        self.fold=device("fold", "foldable", [("sm","portrait"),("md","portrait"),("lg","landscape")])

    def plan(self, targets, devices=None):
        return allocate([dict(issueId="I1", targets=targets)], devices or [self.phone,self.fold])

    def test_dedup_phone_and_fold_sm_and_concentrate_device(self):
        p=self.plan([target("phone-sm",sourceForms=["phone"]),target("fold-sm",sourceForms=["foldable"]),target("fold-md","md")])
        self.assertEqual(len(p["assignments"]),2)
        self.assertEqual({a["device_sn"] for a in p["assignments"]},{"fold"})
        row=p["assignments"][0]
        self.assertEqual(row["device_sn"],"fold")
        self.assertEqual(len(row["states"]),1)
        self.assertEqual(row["states"][0]["targetIds"],["phone-sm","fold-sm"])
        self.assertEqual(row["states"][0]["sourceForms"],["phone","foldable"])

    def test_exact_phone_requirement_cannot_be_replaced(self):
        p=self.plan([target("phone-sm",deviceConstraint={"form":"phone"}),target("fold-sm",deviceConstraint={"form":"foldable"})])
        self.assertEqual({a["device_sn"] for a in p["assignments"]},{"phone","fold"})
        missing=self.plan([target("phone-sm",deviceConstraint={"form":"phone"})],[self.fold])
        self.assertEqual(len(missing["unavailable"]),1)

    def test_orientation_and_transition_are_not_deduplicated(self):
        d=device("pad","tablet",[("md","portrait"),("md","landscape")])
        p=self.plan([target("p","md",orientation="portrait"),target("l","md",orientation="landscape"),target("transition","md",sequenceId="fold-unfold",sequenceOrder=0)],[d])
        self.assertEqual(len(p["assignments"]),3)

    def test_missing_breakpoint_remains_unavailable_not_substituted(self):
        p=self.plan([target("xl","xl")])
        self.assertEqual(p["assignments"],[])
        self.assertEqual(len(p["unavailable"]),1)

    def test_tie_prefers_trifold_and_uses_additional_device_for_xl(self):
        tri=device("tri","trifold",[("sm","portrait"),("md","portrait"),("lg","landscape")])
        pad=device("pad","tablet",[("xl","landscape")])
        p=self.plan([target(bp,bp) for bp in ("sm","md","lg","xl")],[self.fold,tri,pad])
        self.assertEqual([a["device_sn"] for a in p["assignments"]],["tri","tri","tri","pad"])

    def test_no_cross_issue_dedup_or_input_mutation(self):
        req=[dict(issueId="I1",targets=[target("sm")]),dict(issueId="I2",targets=[target("sm")])]
        old=copy.deepcopy(req)
        self.assertEqual(len(allocate(req,[self.fold])["assignments"]),2)
        self.assertEqual(req,old)

    def test_reject_invalid_or_unsupported_constraints(self):
        for t in [target("x","unknown"),target("x",deviceConstraint={"imagined":True}),target("x",orientation="sideways")]:
            with self.assertRaises(ValueError):self.plan([t])

    def test_case_binding_coverage_and_duplicate_guards(self):
        p=self.plan([target("sm")])
        c=dict(issueId="I1",device_sn="fold",verifyStates=[dict(id="sm",breakpoint="sm",coverageTargetIds=["sm"])])
        validate_cases(p,[c])
        for cases in [[],[c,c],[dict(c,device_sn="phone")],[dict(c,verifyStates=[dict(breakpoint="md",coverageTargetIds=["sm"])])]]:
            with self.assertRaises(ValueError):validate_cases(p,cases)

    def test_cli_generates_plan_and_refuses_overwrite(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            (root/"requirements.json").write_text(json.dumps({"issues":[dict(issueId="I1",targets=[target("sm")])]}))
            (root/"devices.json").write_text(json.dumps({"devices":[self.fold]}))
            args=[sys.executable,"assets/hypium/issue_coverage.py","--requirements",str(root/"requirements.json"),"--devices",str(root/"devices.json"),"--output",str(root/"coverage-plan.json")]
            self.assertEqual(subprocess.run(args,capture_output=True).returncode,0)
            self.assertEqual(subprocess.run(args,capture_output=True).returncode,2)

    def test_unknown_breakpoint_preserves_device_scope(self):
        t=dict(id="native",coverageMode="device",deviceConstraint={"form":"phone"},source="issue",requirement="保留设备要求")
        p=self.plan([t])
        self.assertEqual(p["assignments"][0]["device_sn"],"phone")
        self.assertNotIn("breakpoint",p["assignments"][0]["states"][0]["deviceState"])
        missing=self.plan([t],[self.fold])
        self.assertEqual(len(missing["unavailable"]),1)

    def test_coverage_plan_checked_by_existing_planner(self):
        from assets.hypium.issue_execution_plan import write_artifacts, next_group
        from test_issue_execution_plan import case
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            folder=root/"cases/test"
            folder.mkdir(parents=True)
            c=case("test",sn="fold")
            c["issueId"]="I1"
            c["verifyStates"]=[dict(id="sm",entryTiming="on_page",breakpoint="sm",coverageTargetIds=["sm"])]
            (folder/"case.json").write_text(json.dumps(c))
            coverage=self.plan([target("sm")])
            cp=root/"coverage-plan.json"
            cp.write_text(json.dumps(coverage))
            devices=root/"devices.json"
            devices.write_text(json.dumps({"devices":[dict(sn="fold",loginState="anonymous")]}))
            _, plan=write_artifacts(root,devices)
            self.assertIn("coverageFingerprint",plan)
            self.assertEqual(next_group(root)["status"],"current")
            cp.write_text(json.dumps(coverage,indent=2))
            with self.assertRaisesRegex(ValueError,"覆盖计划已改变"):
                next_group(root)
            cp.unlink()
            with self.assertRaisesRegex(ValueError,"覆盖计划缺失"):
                next_group(root)

    def test_three_breakpoints_are_three_cases_but_one_page_group(self):
        from assets.hypium.issue_execution_plan import build_plan
        from test_issue_execution_plan import case
        p=self.plan([target(bp,bp) for bp in ("sm","md","lg")])
        self.assertEqual(len(p["assignments"]),3)
        cases=[]
        for assignment in p["assignments"]:
            row=assignment["states"][0]
            bp=row["required"]["breakpoint"]
            c=case("I1-"+bp,sn=assignment["device_sn"])
            c["issueId"]="I1"
            c["verifyStates"]=[dict(id=bp,entryTiming="on_page",coverageTargetIds=row["targetIds"],**row["required"])]
            cases.append(c)
        validate_cases(p,cases)
        groups=build_plan(cases,[dict(sn="fold",loginState="anonymous")])["groups"]
        self.assertEqual(len(groups),1)
        self.assertEqual(len(groups[0]["caseIds"]),3)
        combined=dict(cases[0],verifyStates=[state for c in cases for state in c["verifyStates"]])
        with self.assertRaisesRegex(ValueError,"独立断点"):
            validate_cases(p,[combined])

    def test_comparison_keeps_order_and_single_case(self):
        p=self.plan([target("after","lg",sequenceId="unfold",sequenceOrder=1),target("before","sm",sequenceId="unfold",sequenceOrder=0)])
        self.assertEqual(len(p["assignments"]),1)
        rows=p["assignments"][0]["states"]
        self.assertEqual([r["targetIds"] for r in rows],[["before"],["after"]])
        states=[dict(id=str(i),coverageTargetIds=r["targetIds"],**r["required"]) for i,r in enumerate(rows)]
        c=dict(issueId="I1",device_sn="fold",verifyStates=states)
        validate_cases(p,[c])
        with self.assertRaises(ValueError):
            validate_cases(p,[dict(c,verifyStates=list(reversed(states)))])
        split=[dict(c,verifyStates=[state]) for state in states]
        with self.assertRaises(ValueError):validate_cases(p,split)

    def test_comparison_cannot_split_across_devices_or_ignore_missing_state(self):
        phone=device("phone","phone",[("sm","portrait")])
        tablet=device("pad","tablet",[("lg","landscape")])
        targets=[target("before","sm",sequenceId="flow",sequenceOrder=0),target("after","lg",sequenceId="flow",sequenceOrder=1)]
        p=self.plan(targets,[phone,tablet])
        self.assertEqual(p["assignments"],[])
        self.assertEqual(len(p["unavailable"]),2)
        targets[1]["breakpoint"]="xl"
        p=self.plan(targets,[self.fold])
        self.assertEqual(p["assignments"],[])
        self.assertEqual(len(p["unavailable"]),2)
