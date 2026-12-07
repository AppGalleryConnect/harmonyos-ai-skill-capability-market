import copy
import json
from pathlib import Path
import tempfile
import unittest
from assets.hypium.shared_execution import execution_units, sync_unit
from assets.hypium.issue_execution_plan import build_plan
from test_issue_execution_plan import case

class SharedExecutionTests(unittest.TestCase):
    def cases(self):
        cases=[case('A'),case('B')]
        for c in cases:
            c.update(test_steps=[{'action':'observe'}],capturePoints=[{'id':'initial'}],healthEvidence={'page_top':['initial']})
        return cases

    def test_complete_same_plan_shares_but_original_cases_remain(self):
        cases=self.cases();original=copy.deepcopy(cases)
        plan=build_plan(cases,[{'sn':'fold-1','loginState':'anonymous'}])
        self.assertEqual(len(plan['groups']),1)
        self.assertEqual(plan['groups'][0]['executionUnits'][0]['caseIds'],['A','B'])
        self.assertEqual(cases,original)
        self.assertEqual(len(plan['cases']),2)

    def test_different_breakpoint_operation_or_capture_never_shares(self):
        for field,value in [('verifyStates',[{'id':'wide','entryTiming':'on_page','breakpoint':'lg'}]),('test_steps',[{'action':'click'}]),('capturePoints',[{'id':'another'}]),('healthEvidence',{'page_views':['initial']})]:
            cases=self.cases();cases[1][field]=value
            self.assertEqual(len(execution_units(cases)),2)
        cases=self.cases();cases[0].pop('test_steps');cases[1].pop('test_steps')
        self.assertEqual(len(execution_units(cases)),2)

    def test_sync_copies_evidence_only_and_rejects_conflicting_or_unsafe_target(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);a=root/'cases/A';b=root/'cases/B';a.mkdir(parents=True);b.mkdir()
            (a/'view.png').write_bytes(b'image');(a/'layout.json').write_text('{}')
            captures=[dict(capture_id='initial',screenshot='view.png',layout_tree='layout.json')]
            (a/'captures.json').write_text(json.dumps(captures))
            (a/'execution-receipt.json').write_text('{"status":"executed","capture_count":1}')
            unit=execution_units(self.cases())[0]
            sync_unit(root,unit)
            self.assertEqual((b/'view.png').read_bytes(),b'image')
            self.assertFalse((b/'result.json').exists())
            self.assertEqual(json.loads((b/'execution-receipt.json').read_text())['sharedFromCaseId'],'A')
            (b/'result.json').write_text('{}')
            with self.assertRaisesRegex(ValueError,'已有判定'):sync_unit(root,unit)
            unit['primaryCaseId']='../outside'
            with self.assertRaises(ValueError):sync_unit(root,unit)

    def test_login_conflicts_isolate_but_anchor_descriptions_and_data_do_not_split(self):
        a,b=self.cases();b['preconditions']['startAnchor']['text']='另一个描述'
        b['businessPreconditions']={'minimumCount':3}
        self.assertEqual(len(build_plan([a,b],[{'sn':'fold-1','loginState':'anonymous'}])['groups']),1)
        a['preconditions']['loginState']='anonymous';b['preconditions']['loginState']='loggedIn'
        self.assertEqual(len(build_plan([a,b],[{'sn':'fold-1','loginState':'anonymous'}])['groups']),2)

    def test_singleton_without_capture_plan_needs_no_fanout(self):
        c=self.cases()[0];c.pop('capturePoints')
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(sync_unit(Path(tmp),execution_units([c])[0]),['A'])

    def test_invalid_capture_plan_is_rejected_before_execution(self):
        for captures in ([{}],[{'id':'x'},{'id':'x'}],{'id':'x'},[{'id':''}]):
            c=self.cases()[0];c['capturePoints']=captures
            with self.assertRaisesRegex(ValueError,'capturePoints'):
                execution_units([c])
