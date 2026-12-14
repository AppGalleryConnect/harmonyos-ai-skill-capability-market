import copy
import json
from pathlib import Path
import unittest
from assets.hypium.device_capabilities import resolve, probe, runtime_registry, DEFAULT_REGISTRY, allocate_forms
from assets.hypium.issue_coverage import allocate

class DeviceCapabilitiesTests(unittest.TestCase):
    def setUp(self):
        self.reg=json.loads(DEFAULT_REGISTRY.read_text(encoding='utf-8'))
        self.identity={'product':'HUAWEI Mate XT 2 | ULTIMATE DESIGN','model':'LAP-AL10'}

    def test_real_xt2_name_variant_exact_model_supplies_lg(self):
        device=resolve('new-sn',self.identity,self.reg)
        self.assertTrue(device['profileMatched'])
        self.assertEqual(device['deviceType'],'foldable')
        self.assertEqual(device['form'],'foldable')
        self.assertEqual(device['foldFamily'],'trifold')
        self.assertEqual(device['matchBasis'],'product-model')
        self.assertEqual({s['breakpoint'] for s in device['states']},{'sm','md','lg'})
        lg=next(s for s in device['states'] if s['breakpoint']=='lg')
        self.assertEqual((lg['foldState'],lg['orientation']),('full','landscape'))
        target=dict(id='lg',breakpoint='lg',source='issue',requirement='大屏检查')
        plan=allocate([dict(issueId='I',targets=[target])],[device])
        self.assertFalse(plan['unavailable'])
        self.assertEqual(plan['assignments'][0]['states'][0]['deviceState']['foldState'],'full')

    def test_unknown_and_conflicting_identity_do_not_guess(self):
        self.assertEqual(resolve('s',dict(product='Unknown tri fold',model='unknown'),self.reg)['states'],[])
        value=resolve('s',dict(product='HUAWEI Mate X5',model='LAP-AL10'),self.reg)
        self.assertEqual(value['status'],'identity_conflict')

    def test_runtime_registry_binds_new_sn_without_mutating_source(self):
        before=copy.deepcopy(self.reg)
        device=resolve('new-sn',self.identity,self.reg)
        runtime=runtime_registry(self.reg,[device])
        self.assertEqual(runtime['fold_control']['per_device']['new-sn']['full_form']['arg'],'-g')
        self.assertEqual(runtime['fold_control']['per_device']['new-sn']['extra_forms']['expanded']['arg'],'-f')
        self.assertEqual(self.reg,before)

    def test_probe_failure_does_not_hide_other_device(self):
        def reader(sn):
            if sn=='bad': raise OSError('offline')
            return self.identity
        report=probe(['bad','ok','ok'],self.reg,reader)
        self.assertEqual(len(report['devices']),2)
        self.assertEqual(report['devices'][0]['status'],'probe_failed')
        self.assertTrue(report['devices'][1]['profileMatched'])

    def test_malformed_table_fails_explicitly(self):
        self.reg['breakpoint_models']['HUAWEI Mate XT2']['breakpoints']['lg']=[{'orientation':'sideways'}]
        with self.assertRaises(ValueError): resolve('s',self.identity,self.reg)

    def test_normalized_trifold_remains_highest_priority_and_matches_foldable(self):
        tri=resolve('z-tri',self.identity,self.reg)
        wide=resolve('a-wide',dict(product='HUAWEI Pura X Max',model='HOP-AL00'),self.reg)
        target=dict(id='lg',breakpoint='lg',deviceConstraint={'form':'foldable'},source='issue',requirement='大屏')
        plan=allocate([dict(issueId='I',targets=[target])],[wide,tri])
        self.assertEqual(plan['assignments'][0]['device_sn'],'z-tri')
        self.assertEqual(plan['assignments'][0]['form'],'foldable')

    def test_table_only_has_three_device_types_and_explicit_trifold_family(self):
        for profile in self.reg['breakpoint_models'].values():
            self.assertIn(profile['deviceType'],('phone','foldable','tablet'))
            if profile['profileId']=='trifold':
                self.assertEqual(profile['deviceType'],'foldable')
                self.assertEqual(profile['foldFamily'],'trifold')

    def test_forms_share_breakpoints_on_one_trifold_without_phone_requirement(self):
        tri=resolve('z-tri',self.identity,self.reg)
        wide=resolve('a-wide',dict(product='HUAWEI Pura X Max',model='HOP-AL00'),self.reg)
        report=allocate_forms(['phone','foldable','tablet'],[wide,tri],self.reg)
        self.assertEqual(report['requiredBreakpoints'],['sm','md','lg'])
        self.assertEqual(len(report['assignments']),3)
        self.assertFalse(report['unavailable'])
        self.assertEqual({r['device_sn'] for r in report['assignments']},{'z-tri'})
        self.assertEqual(next(r for r in report['assignments'] if r['breakpoint']=='lg')['entry'],dict(foldState='full',orientation='landscape'))
        md=next(r for r in report['assignments'] if r['breakpoint']=='md')
        self.assertEqual(md['entry']['orientation'],'portrait')
        self.assertEqual(len(md['entryCandidates']),2)

    def test_phone_scope_can_use_foldable_and_unmatched_cannot_supply_points(self):
        tri=resolve('tri',self.identity,self.reg)
        report=allocate_forms(['phone'],[tri],self.reg)
        self.assertEqual(len(report['assignments']),1)
        self.assertEqual(report['assignments'][0]['breakpoint'],'sm')
        report=allocate_forms(['foldable'],[dict(sn='bad',profileMatched=False,states=[])],self.reg)
        self.assertFalse(report['assignments'])
        self.assertEqual({r['breakpoint'] for r in report['unavailable']},{'sm','md','lg'})

    def test_concentration_before_priority_and_extra_xl_on_second_device(self):
        tri=resolve('tri',self.identity,self.reg)
        self.reg['breakpoint_models']['Test XL Tablet']=dict(deviceType='tablet',breakpoints={'xl':[{'orientation':'landscape'}]})
        xl=dict(sn='xl',deviceType='tablet',form='tablet',profileMatched=True,product='Test XL Tablet',states=[dict(breakpoint='xl',orientation='landscape',basis='test')])
        report=allocate_forms(['foldable','tablet'],[tri,xl],self.reg)
        self.assertEqual(len(report['assignments']),4)
        self.assertEqual(next(r for r in report['assignments'] if r['breakpoint']=='xl')['device_sn'],'xl')
        # More distinct requested breakpoints wins before the family priority tie-breaker.
        tri['states']=[s for s in tri['states'] if s['breakpoint']=='sm']
        wide=resolve('wide',dict(product='HUAWEI Pura X Max',model='HOP-AL00'),self.reg)
        report=allocate_forms(['foldable'],[tri,wide],self.reg)
        self.assertEqual({r['device_sn'] for r in report['assignments']},{'wide'})

    def test_incomplete_coverage_is_explicit_and_input_is_unchanged(self):
        x5=resolve('x5',dict(product='HUAWEI Mate X5',model='ALT-AL10'),self.reg)
        before=copy.deepcopy(x5)
        report=allocate_forms(['foldable'],[x5],self.reg)
        self.assertEqual([r['breakpoint'] for r in report['unavailable']],['lg'])
        self.assertEqual(x5,before)
        self.assertEqual(allocate_forms(['phone','phone'],[x5],self.reg)['requestedForms'],['phone'])

    def test_only_new_breakpoints_are_assigned_when_previous_coverage_provided(self):
        tri=resolve('tri',self.identity,self.reg)
        report=allocate_forms(['foldable'],[tri],self.reg,covered=['sm','md'])
        self.assertEqual(report['alreadyCoveredBreakpoints'],['sm','md'])
        self.assertEqual([r['breakpoint'] for r in report['assignments']],['lg'])
        self.assertFalse(allocate_forms(['phone'],[tri],self.reg,covered=['sm'])['assignments'])

    def test_md_prefers_double_panel_portrait_even_if_table_order_changes(self):
        tri=resolve('tri',self.identity,self.reg)
        tri['states'].reverse()
        report=allocate_forms(['foldable'],[tri],self.reg)
        md=next(r for r in report['assignments'] if r['breakpoint']=='md')
        self.assertEqual(md['entry'],dict(foldState='expanded',orientation='portrait'))
