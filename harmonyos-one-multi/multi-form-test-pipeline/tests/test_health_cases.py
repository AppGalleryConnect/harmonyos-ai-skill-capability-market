import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from assets.hypium.health_cases import prepare, health_cases
from assets.hypium.issue_execution_plan import write_artifacts, next_group
from assets.hypium.llm_judge import collect_run_report
from assets.hypium.execution_audit import audit
from test_issue_execution_plan import case
from test_ux_result_import import sample


class IndependentHealthTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.prompts = self.root / "prompts.json"
        roles = [["page_top"],["before_scroll","after_scroll"],["page_views"],
                 ["before_keyboard","keyboard_shown"],["popup_open"],["page_views"]]
        self.prompts.write_text(json.dumps({"items":[{"id":f"UX-H-{n:02d}", "evidenceRequirements":
          [{"role":r,"min":1} for r in rs]} for n,rs in enumerate(roles,1)]}),encoding="utf-8")
        self.devices = self.root / "devices.json"
        self.devices.write_text('{"devices":[{"sn":"fold-1","loginState":"anonymous"}]}')
        for cid in ("A","B"):
            self.make_case(cid)
        write_artifacts(self.root, self.devices)

    def make_case(self, cid):
        folder = self.root / "cases" / cid
        folder.mkdir(parents=True)
        c = case(cid)
        c.update(detectionItems=[dict(itemId="ADAPT-"+cid)], healthEvidence=dict(page_top=["initial"]))
        (folder/"case.json").write_text(json.dumps(c),encoding="utf-8")
        (folder/"view.png").write_bytes(b"image")
        (folder/"layout.json").write_text('{"attributes":{}}')
        (folder/"captures.json").write_text(json.dumps([dict(capture_id="initial",screenshot="view.png",
            layout_tree="layout.json",device_state=dict(display_width=1200,display_height=2000,orientation="portrait"))]))
        (folder/"execution-receipt.json").write_text('{"status":"executed","capture_count":1}')

    def test_dedup_across_case_names_and_capture_ids_and_refresh_index(self):
        b=self.root/"cases/B"
        c=json.loads((b/"case.json").read_text(encoding="utf-8"));c["healthEvidence"]={"page_top":["renamed"]}
        c["pageIdentity"]["basis"]="same page independently described"
        (b/"case.json").write_text(json.dumps(c))
        caps=json.loads((b/"captures.json").read_text(encoding="utf-8"));caps[0]["capture_id"]="renamed"
        (b/"captures.json").write_text(json.dumps(caps))
        (self.root/"execution-plan.json").unlink()
        write_artifacts(self.root,self.devices)
        ids=prepare(self.root,["A","B"],self.prompts)
        self.assertEqual(len(ids),1)
        h=health_cases(self.root)[0]
        self.assertEqual(h["healthEvidenceSet"]["sourceCaseIds"],["A","B"])
        self.assertNotIn("issueId",h)
        self.assertEqual([x["itemId"] for x in h["detectionItems"]],["UX-H-01","UX-H-03","UX-H-06"])
        for cid in ("A","B"):
            c=json.loads((self.root/"cases"/cid/"case.json").read_text(encoding="utf-8"))
            self.assertEqual(c["detectionItems"],[dict(itemId="ADAPT-"+cid)])
            self.assertNotIn("healthCaseId",c)
        self.assertEqual(prepare(self.root,["A","B"],self.prompts),ids)
        index,_=write_artifacts(self.root,refresh_index=True)
        self.assertEqual(len(index["adaptTestCases"]),2)
        self.assertEqual(len(index["uxHealthTestCases"]),1)

    def test_no_merge_when_page_device_state_layout_image_role_or_contract_changes(self):
        for mutation in ("page","state","layout","image","role","contract"):
            with self.subTest(mutation=mutation):
                first=prepare(self.root,["A"],self.prompts)[0]
                folder=self.root/"cases/B"
                c=json.loads((folder/"case.json").read_text(encoding="utf-8"))
                if mutation=="page":c["pageIdentity"]["sourcePath"]="other.ets"
                if mutation=="role":c["healthEvidence"]={"page_views":["initial"]}
                if mutation=="layout":(folder/"layout.json").write_text('{"changed":1}')
                if mutation=="image":(folder/"view.png").write_bytes(b"changed")
                if mutation=="state":
                    caps=json.loads((folder/"captures.json").read_text(encoding="utf-8"));caps[0]["device_state"]["orientation"]="landscape"
                    (folder/"captures.json").write_text(json.dumps(caps))
                if mutation=="contract":
                    rules=json.loads(self.prompts.read_text(encoding="utf-8"));rules["revision"]=mutation
                    self.prompts.write_text(json.dumps(rules))
                (folder/"case.json").write_text(json.dumps(c))
                self.assertNotEqual(prepare(self.root,["B"],self.prompts)[0],first)
                # Restore the second source for each independent comparison.
                import shutil
                shutil.rmtree(folder);self.make_case("B")

    def test_batch_only_runs_after_all_adapt_and_health_does_not_gate_groups(self):
        # v2.2.148 两段式：生成止于 prepared 并给出待判定清单；判定由 Agent 逐例
        # subagent 编排（此处以 import_result 模拟 ingest 产物接入）后 --complete 收口。
        from assets.hypium.health_batch import run
        from assets.hypium.ux_result_import import import_result
        with self.assertRaisesRegex(ValueError,'Adapt'):
            run(self.root,self.prompts)
        for cid in ('A','B'):
            data=sample(('pass',));data['case_id']=cid;data['results'][0]['item_id']='ADAPT-'+cid
            native=self.root/(cid+'.json');native.write_text(json.dumps(data))
            import_result(self.root/'cases'/cid,native)
        self.assertEqual(next_group(self.root)['status'],'completed')
        before={cid:(self.root/'cases'/cid/'case.json').read_bytes() for cid in ('A','B')}
        phase=run(self.root,self.prompts)
        self.assertEqual(phase['status'],'prepared')
        self.assertEqual(len(phase['caseIds']),1)
        self.assertEqual(phase['pending_judgment'],phase['caseIds'])
        # 生成阶段零判定：Health 目录尚无 result；Adapt case 不被改写
        self.assertFalse((self.root/'cases'/phase['caseIds'][0]/'result.json').exists())
        for cid in before:self.assertEqual((self.root/'cases'/cid/'case.json').read_bytes(),before[cid])
        # Health 判定逐例接入（subagent 编排的 ingest 产物），完成不门禁分组
        hid=phase['caseIds'][0];folder=self.root/'cases'/hid
        data=sample(('pass',)*len(json.loads((folder/'case.json').read_text(encoding='utf-8'))['detectionItems']))
        data['case_id']=hid
        for row,item in zip(data['results'],json.loads((folder/'case.json').read_text(encoding='utf-8'))['detectionItems']):row['item_id']=item['itemId']
        native=self.root/'native-health.json';native.write_text(json.dumps(data))
        import_result(folder,native)
        final=run(self.root,complete=True)
        self.assertEqual(final['status'],'completed')
        self.assertEqual(final['usage']['total_tokens'],5)
        self.assertTrue(audit(self.root)['complete'])
        self.assertEqual(next_group(self.root)['status'],'completed')
        self.assertEqual(collect_run_report(str(self.root))['tokens_total']['total_tokens'],15)

    def test_invalid_or_existing_result_does_not_modify_adapt(self):
        a=self.root/"cases/A"
        before=(a/"case.json").read_bytes()
        (a/"result.json").write_text('{"results":[]}')
        self.assertEqual(len(prepare(self.root,["A"],self.prompts)),1)
        self.assertEqual((a/"case.json").read_bytes(),before)
        (a/"result.json").unlink()
        (a/"layout.json").unlink()
        with self.assertRaises(ValueError):prepare(self.root,["A"],self.prompts)
        self.assertEqual((a/"case.json").read_bytes(),before)

    def test_completed_health_is_reused_without_copying_result_or_usage(self):
        hid=prepare(self.root,["A"],self.prompts)[0]
        folder=self.root/"cases"/hid
        (folder/"result.json").write_text('{"results":[],"tokens":{"total_tokens":123}}')
        before=(folder/"result.json").read_bytes()
        self.assertEqual(prepare(self.root,["B"],self.prompts),[hid])
        self.assertEqual((folder/"result.json").read_bytes(),before)
        self.assertFalse((self.root/"cases/B/result.json").exists())

    def test_tampered_shared_evidence_is_not_silently_reused(self):
        hid=prepare(self.root,["A"],self.prompts)[0]
        folder=self.root/"cases"/hid
        capture=json.loads((folder/"captures.json").read_text(encoding="utf-8"))[0]
        (folder/capture["screenshot"]).write_bytes(b"tampered")
        with self.assertRaisesRegex(ValueError,"证据已改变"):
            prepare(self.root,["B"],self.prompts)

    def test_identity_is_prompts_only_config_retired(self):
        # v2.2.148：config 随 subagent 判定退役——用例身份只含契约（prompts 指纹）；
        # 根下 config.yaml 存在与否、内容为何，均不影响 Health 身份判定。
        config=self.root/"config.yaml"
        config.write_text('execute_model: {name: first}')
        first=prepare(self.root,["A"],self.prompts)[0]
        config.write_text('execute_model: {name: second}')
        self.assertEqual(prepare(self.root,["B"],self.prompts),[first])

    def test_legacy_receipt_without_count_is_supported_but_wrong_count_rejected(self):
        (self.root/"cases/A/execution-receipt.json").write_text('{"status":"executed"}')
        self.assertEqual(len(prepare(self.root,["A"],self.prompts)),1)
        (self.root/"cases/B/execution-receipt.json").write_text('{"status":"executed","capture_count":99}')
        with self.assertRaisesRegex(ValueError,"采证数量"):
            prepare(self.root,["B"],self.prompts)

    def test_platform_boundaries_are_script_owned_and_fail_closed(self):
        from assets.hypium.health_batch import stage_boundary
        from unittest.mock import patch
        import subprocess
        task=self.root/'task'
        output=task/'project/.onemulti/output/run-test'
        output.mkdir(parents=True)
        with patch('assets.hypium.health_batch.subprocess.run') as call:
            stage_boundary(output,'case_execution')
            call.assert_not_called()
            (task/'stage-events-client.json').write_text('{}')
            stage_boundary(output,'case_execution')
            stage_boundary(output,'health_checks')
            self.assertEqual([c.args[0][-2:] for c in call.call_args_list],[['case_execution','--complete'],['health_checks','--complete']])
            self.assertTrue(all(c.kwargs['check'] for c in call.call_args_list))
            call.side_effect=subprocess.CalledProcessError(1,['stage-timing.py'])
            with self.assertRaises(subprocess.CalledProcessError):
                stage_boundary(output,'health_checks')

    def test_health_review_is_final_phase_only_and_disabled_is_zero(self):
        from assets.hypium.health_batch import run
        from assets.hypium.ux_result_import import import_result
        for cid in ('A','B'):
            data=sample(('pass',));data['case_id']=cid;data['results'][0]['item_id']='ADAPT-'+cid
            native=self.root/(cid+'.json');native.write_text(json.dumps(data))
            import_result(self.root/'cases'/cid,native)
        self.assertEqual(run(self.root,disabled=True)['duration_ms'],0)
        self.assertEqual(run(self.root,complete=True)['duration_ms'],0)
        (self.root/'health-phase.json').unlink()
        phase=run(self.root,self.prompts)
        self.assertEqual(phase['status'],'prepared')
        self.assertEqual(phase['pending_judgment'],phase['caseIds'])
        self.assertEqual(next_group(self.root)['status'],'completed')
        self.assertFalse(audit(self.root,require_health=True)['complete'])
        hid=phase['caseIds'][0];folder=self.root/'cases'/hid
        data=sample(('fail','pass','pass'));data['case_id']=hid
        for row,item in zip(data['results'],json.loads((folder/'case.json').read_text(encoding='utf-8'))['detectionItems']):row['item_id']=item['itemId']
        native=self.root/'native-health.json';native.write_text(json.dumps(data))
        result=import_result(folder,native)
        self.assertEqual(run(self.root,complete=True)['status'],'review_required')
        self.assertEqual(next_group(self.root)['status'],'completed')
        result['execution_review']={'items':[dict(item_id='UX-H-01',decision='confirmed_fail',reason='visible issue',evidence=[json.loads((folder/'captures.json').read_text(encoding='utf-8'))[0]['screenshot']])]}
        (folder/'result.json').write_text(json.dumps(result))
        final=run(self.root,complete=True)
        self.assertEqual(final['status'],'completed')
        self.assertEqual(json.loads((folder/'execution-receipt.json').read_text(encoding='utf-8'))['lifecycle']['status'],'failed')
        self.assertTrue(audit(self.root,require_health=True)['complete'])
        self.assertEqual(run(self.root,complete=True)['completed_at'],final['completed_at'])
        # 中断的模型结果不能被当成完整 Health，不能提前封存阶段结束时间。
        result['judgment_status']='interrupted'
        (folder/'result.json').write_text(json.dumps(result))
        from unittest.mock import patch
        with patch('assets.hypium.health_batch.case_terminal',return_value=(True,'interrupted')):
            pending=run(self.root,complete=True)
        self.assertEqual(pending['status'],'review_required')
        self.assertNotIn('completed_at',pending)

    def test_health_naming_fits_windows_max_path(self):
        ids=prepare(self.root,["A"],self.prompts)
        h=health_cases(self.root)[0]
        self.assertEqual(h["caseId"],ids[0])
        self.assertEqual(len(h["caseId"]),len("HEALTH-")+24)
        self.assertEqual(len(h["healthEvidenceSet"]["fingerprint"]),64)
        caps=json.loads((self.root/"cases"/ids[0]/"captures.json").read_text(encoding="utf-8"))
        self.assertEqual(len(caps),1)
        cap=caps[0]
        self.assertLessEqual(len(cap["capture_id"]),len("capture-")+24+2)
        self.assertEqual(Path(cap["screenshot"]).stem,cap["capture_id"])
        self.assertLessEqual(len(cap["screenshot"]),len("screenshots/")+len("capture-")+24+2+len(".jpeg"))
        self.assertEqual(Path(cap["layout_tree"]).stem,cap["capture_id"])
        self.assertLessEqual(len(cap["layout_tree"]),len("layout_trees/")+len("capture-")+24+2+len(".json"))
        # 同证据再次 prepare 复用同一短名目录（截断确定性 + 幂等）
        self.assertEqual(prepare(self.root,["A"],self.prompts),ids)
        self.assertEqual(len(health_cases(self.root)),1)
