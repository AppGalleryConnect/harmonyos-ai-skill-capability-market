import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from assets.hypium.verification_plan import expand
from assets.hypium.device_capabilities import DEFAULT_REGISTRY, resolve
from assets.hypium.issue_coverage import allocate

class VerificationPlanTests(unittest.TestCase):
    def setUp(self):
        self.registry=json.loads(DEFAULT_REGISTRY.read_text(encoding='utf-8'))
        self.decisions={'issues':[dict(issueId='I1',page='Page.ets',targetForms=['phone'],verification=[dict(form='foldable',checkId='C',routeId='R',check='检查列表布局')])]}
        self.tri=resolve('tri',dict(product='HUAWEI Mate XT 2 | ULTIMATE DESIGN',model='LAP-AL10'),self.registry)

    def targets(self): return expand(self.decisions,self.registry)['issues'][0]['targets']

    def test_foldable_without_breakpoint_produces_three_independent_assignments(self):
        result=expand(self.decisions,self.registry)
        self.assertEqual([t['breakpoint'] for t in result['issues'][0]['targets']],['sm','md','lg'])
        self.assertEqual({tuple(t['sourceForms']) for t in result['issues'][0]['targets']},{('foldable',)})
        plan=allocate(result['issues'],[self.tri])
        self.assertEqual(len(plan['assignments']),3)
        self.assertFalse(plan['unavailable'])
        self.assertEqual({a['device_sn'] for a in plan['assignments']},{'tri'})
        self.assertTrue(all(len(a['states'])==1 for a in plan['assignments']))

    def test_explicit_breakpoints_only_not_form_expansion(self):
        row=self.decisions['issues'][0]['verification'][0]
        row['breakpoint']='lg'
        self.assertEqual([t['breakpoint'] for t in self.targets()],['lg'])
        del row['breakpoint'];row['breakpoints']=['md','lg','md']
        self.assertEqual([t['breakpoint'] for t in self.targets()],['md','lg'])
        row['breakpoints']=['xl']
        plan=allocate(expand(self.decisions,self.registry)['issues'],[self.tri])
        self.assertEqual(len(plan['unavailable']),1)
        self.assertEqual(plan['unavailable'][0]['target']['breakpoint'],'xl')

    def test_both_issues_all_forms_six_targets_each_six_assignments_total(self):
        base=self.decisions['issues'][0]
        original=base['verification'][0]
        base['verification']=[dict(original,form=f) for f in ('phone','foldable','tablet')]
        second=copy.deepcopy(base);second['issueId']='I2'
        self.decisions['issues'].append(second)
        before=copy.deepcopy(self.decisions)
        req=expand(self.decisions,self.registry)
        # phone 1 + foldable 3 + tablet 2 = 6 raw targets per issue.
        self.assertEqual([len(i['targets']) for i in req['issues']],[6,6])
        plan=allocate(req['issues'],[self.tri])
        self.assertEqual(len(plan['assignments']),6)
        self.assertEqual(self.decisions,before)

    def test_different_check_or_route_must_not_be_merged(self):
        original=self.decisions['issues'][0]['verification'][0]
        self.decisions['issues'][0]['verification'].extend([dict(original,check='检查图像比例'),dict(original,routeId='OTHER')])
        plan=allocate(expand(self.decisions,self.registry)['issues'],[self.tri])
        self.assertEqual(len(plan['assignments']),9)

    def test_preserve_constraints_and_missing_devices_do_not_shrink_scope(self):
        row=self.decisions['issues'][0]['verification'][0]
        row.update(orientation='portrait',foldState='full',entryTiming='on_page')
        plan=allocate(expand(self.decisions,self.registry)['issues'],[self.tri])
        self.assertEqual(len(plan['assignments']),1)
        self.assertEqual({r['target']['breakpoint'] for r in plan['unavailable']},{'sm','lg'})
        self.assertEqual(plan['assignments'][0]['states'][0]['required']['foldState'],'full')

    def test_bad_explicit_values_missing_form_and_check_fail(self):
        original=copy.deepcopy(self.decisions)
        for changes in (dict(breakpoint='bad'),dict(breakpoints=[]),dict(breakpoint=None),dict(breakpoint='sm',breakpoints=['lg']),dict(form='trifold'),dict(check='')):
            self.decisions=copy.deepcopy(original)
            self.decisions['issues'][0]['verification'][0].update(changes)
            with self.assertRaises(ValueError):self.targets()

    def test_selected_issues_and_explicit_sequence(self):
        second=copy.deepcopy(self.decisions['issues'][0]);second['issueId']='I2'
        self.decisions['issues'].append(second)
        self.assertEqual([i['issueId'] for i in expand(self.decisions,self.registry,['I2'])['issues']],['I2'])
        with self.assertRaises(ValueError):expand(self.decisions,self.registry,['missing'])
        row=second['verification'][0]
        row['verifyStates']=[dict(breakpoint='sm',sequenceId='S',sequenceOrder=1),dict(breakpoint='lg',sequenceId='S',sequenceOrder=2)]
        plan=allocate(expand(self.decisions,self.registry,['I2'])['issues'],[self.tri])
        self.assertEqual(len(plan['assignments']),1)
        self.assertEqual(len(plan['assignments'][0]['states']),2)

    def test_cli_produces_requirements_consumable_by_existing_allocator(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);dec=root/'decisions.json';req=root/'requirements.json';devices=root/'devices.json';out=root/'plan.json'
            dec.write_text(json.dumps(self.decisions),encoding='utf-8')
            devices.write_text(json.dumps(dict(devices=[self.tri])),encoding='utf-8')
            for args in (['assets/hypium/verification_plan.py','--decisions',str(dec),'--output',str(req)],['assets/hypium/issue_coverage.py','--requirements',str(req),'--devices',str(devices),'--output',str(out)]):
                completed=subprocess.run([sys.executable,*args],capture_output=True)
                self.assertEqual(completed.returncode,0,completed.stderr)
            self.assertEqual(len(json.loads(out.read_text(encoding='utf-8'))['assignments']),3)

    def test_missing_empty_and_null_verification_plan_fall_back_to_target_forms(self):
        for value in ('missing',[],None):
            issue=self.decisions['issues'][0]
            issue.pop('verification',None)
            if value!='missing':issue['verification']=value
            issue.update(targetForms=['phone','foldable','tablet'],problem='商品卡片被截断',proposal='展示完整标题',routeId='R')
            before=copy.deepcopy(self.decisions)
            req=expand(self.decisions,self.registry)
            self.assertEqual(len(req['issues'][0]['targets']),6)
            self.assertEqual(req['issues'][0]['verificationSource'],'targetForms')
            self.assertTrue(all('targetForms[' in t['source'] for t in req['issues'][0]['targets']))
            self.assertTrue(all('商品卡片被截断' in t['requirement'] and '展示完整标题' in t['requirement'] for t in req['issues'][0]['targets']))
            self.assertEqual(len(allocate(req['issues'],[self.tri])['assignments']),3)
            self.assertEqual(self.decisions,before)

    def test_fallback_preserves_explicit_issue_breakpoints_and_state(self):
        issue=self.decisions['issues'][0]
        issue.pop('verification');issue.update(targetForms=['foldable'],problem='遮挡',breakpoint='lg',orientation='landscape',foldState='full')
        targets=self.targets()
        self.assertEqual(len(targets),1)
        self.assertEqual(targets[0]['breakpoint'],'lg')
        self.assertEqual(targets[0]['orientation'],'landscape')
        self.assertEqual(targets[0]['foldState'],'full')

    def test_malformed_present_plan_does_not_fall_back(self):
        issue=self.decisions['issues'][0];issue['problem']='有效问题'
        for value in ({},'',False,[{}],[dict(form='foldable',check='')]):
            issue['verification']=value
            with self.assertRaises(ValueError):self.targets()

    def test_fallback_requires_scope_and_check_material(self):
        original=copy.deepcopy(self.decisions)
        for forms in (None,[],['unknown'],'foldable'):
            self.decisions=copy.deepcopy(original)
            issue=self.decisions['issues'][0];issue.pop('verification');issue['targetForms']=forms;issue['problem']='问题'
            with self.assertRaises(ValueError):self.targets()
        self.decisions=copy.deepcopy(original);self.decisions['issues'][0].pop('verification')
        with self.assertRaisesRegex(ValueError,'问题描述'):self.targets()

    def test_valid_plan_always_overrides_different_target_forms(self):
        issue=self.decisions['issues'][0];issue['targetForms']=['tablet']
        issue['verification'][0].update(form='phone',breakpoint='sm')
        req=expand(self.decisions,self.registry)['issues'][0]
        self.assertEqual(req['verificationSource'],'verification')
        self.assertEqual([t['sourceForms'] for t in req['targets']],[['phone']])
        self.assertEqual([t['breakpoint'] for t in req['targets']],['sm'])

    def test_status_and_reason_do_not_leak_into_targets(self):
        self.decisions['issues'][0]['verification'][0].update(status='not_verified',reason='尚未执行')
        req=expand(self.decisions,self.registry)['issues'][0]
        self.assertEqual(req['verificationSource'],'verification')
        self.assertTrue(all('status' not in t and 'reason' not in t for t in req['targets']))
        self.assertTrue(all(t['source']=='issues[0].verification[0]' for t in req['targets']))
        self.assertEqual(req['verifications'][0]['status'],'not_verified')
        self.assertEqual(req['verifications'][0]['reason'],'尚未执行')

    def test_stale_verification_plan_field_is_rejected(self):
        issue=self.decisions['issues'][0]
        issue['verificationPlan']=issue.pop('verification')
        with self.assertRaisesRegex(ValueError,'旧版 verificationPlan'):self.targets()
        # verification 也在场时旧字段仍拒绝：在场即陈旧格式信号，不静默择优
        issue['verification']=copy.deepcopy(issue['verificationPlan'])
        with self.assertRaisesRegex(ValueError,'旧版 verificationPlan'):self.targets()
