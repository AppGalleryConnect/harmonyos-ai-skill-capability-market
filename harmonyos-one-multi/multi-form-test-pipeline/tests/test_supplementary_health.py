import json
import tempfile
import unittest
from pathlib import Path
from assets.hypium.supplementary_health import select_health, partition, SCHEMA
from assets.hypium.ux_result_import import import_result
from assets.hypium.case_lifecycle import sync_case
from assets.hypium.llm_judge import collect_run_report
from test_ux_result_import import sample


def attach(folder, prompts):
    # Build historical mixed-case fixtures only; production selection is read-only.
    marker, items, evidence = select_health(folder, prompts)
    case = json.loads((folder/'case.json').read_text())
    case['detectionItems'] = [i for i in case['detectionItems'] if i['itemId'] not in marker['healthItemIds']] + items
    case.update(supplementaryHealth=marker, healthEvidence=evidence)
    (folder/'case.json').write_text(json.dumps(case))
    return marker


class HealthTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.folder = self.root / "cases/CASE-1"
        self.folder.mkdir(parents=True)
        self.case = {"caseId":"CASE-1", "detectionItems":[{"itemId":"ADAPT-1"}],
                     "healthEvidence":{"page_top":["a"], "page_views":["a"]}}
        self.prompts = self.root / "prompts.json"
        roles = [["page_top"],["before_scroll","after_scroll"],["page_views"],
                 ["before_keyboard","keyboard_shown"],["popup_open"],["page_views"]]
        self.prompts.write_text(json.dumps({"items":[{"id":f"UX-H-{n:02d}", "evidenceRequirements":[{"role":r,"min":1} for r in rs]} for n,rs in enumerate(roles,1)]}))
        for name in ("a.png","a.json","b.png","b.json"):
            (self.folder/name).write_text("evidence")
        self.write_case()
        (self.folder/"captures.json").write_text(json.dumps([{"capture_id":i,"screenshot":i+".png","layout_tree":i+".json"} for i in ("a","b")]))
        (self.folder/"execution-receipt.json").write_text('{"status":"executed"}')

    def write_case(self):
        (self.folder/"case.json").write_text(json.dumps(self.case))

    def test_attach_idempotent_only_supported_evidence(self):
        marker = attach(self.folder,self.prompts)
        self.assertEqual(marker["healthItemIds"],["UX-H-01","UX-H-03","UX-H-06"])
        self.assertEqual(set(marker["excluded"]),{"UX-H-02","UX-H-04","UX-H-05"})
        before=(self.folder/"case.json").read_bytes()
        attach(self.folder,self.prompts)
        self.assertEqual(before,(self.folder/"case.json").read_bytes())
        self.assertEqual(len(json.loads(before)["detectionItems"]),4)

    def test_real_pairs_and_popup(self):
        self.case["healthEvidence"].update(before_scroll=["a"],after_scroll=["b"],before_keyboard=["a"],keyboard_shown=["b"],popup_open=["b"])
        self.write_case()
        self.assertEqual(len(attach(self.folder,self.prompts)["healthItemIds"]),6)
        self.case["healthEvidence"]["after_scroll"]=["a"]
        self.write_case()
        self.assertIn("UX-H-02",attach(self.folder,self.prompts)["excluded"])

    def test_uxh01_breakpoint_exemption(self):
        # v2.2.144：UX-H-01 仅 sm 档检测；md/lg/xl 豁免（不挂载 + excluded 留痕），
        # density/宽度缺失或任一采证为 sm 时保守保留。
        def cap(width, density, cid="a"):
            state = {} if density is None else {"display_width": width, "density": density}
            return {"capture_id": cid, "screenshot": cid + ".png", "layout_tree": cid + ".json",
                    "device_state": state}
        for width, density, exempted in ((2127, 480, True), (3184, 480, True), (4320, 480, True),
                                         (1080, 480, False), (0, 0, False), (None, None, False)):
            with self.subTest(width=width, exempted=exempted):
                (self.folder/"captures.json").write_text(json.dumps([cap(width, density)]))
                marker = attach(self.folder, self.prompts)
                if exempted:
                    self.assertNotIn("UX-H-01", marker["healthItemIds"])
                    self.assertEqual(marker["excluded"]["UX-H-01"], "断点豁免：md/lg/xl 不检测留白")
                else:
                    self.assertIn("UX-H-01", marker["healthItemIds"])
                    self.assertNotIn("UX-H-01", marker["excluded"])
        # 混合档防御：任一采证为 sm → 保留检测。
        (self.folder/"captures.json").write_text(json.dumps([cap(2127, 480, "a"), cap(1080, 480, "b")]))
        marker = attach(self.folder, self.prompts)
        self.assertIn("UX-H-01", marker["healthItemIds"])
        self.assertNotIn("UX-H-01", marker["excluded"])

    def test_top_and_scroll_complete_views_without_duplicate_or_fake_scenes(self):
        self.case["healthEvidence"] = {"page_top":["a"], "before_scroll":["a"], "after_scroll":["b"]}
        self.write_case()
        marker = attach(self.folder, self.prompts)
        self.assertEqual(marker["healthItemIds"], ["UX-H-01","UX-H-02","UX-H-03","UX-H-06"])
        evidence = json.loads((self.folder/"case.json").read_text())["healthEvidence"]
        self.assertEqual(evidence["page_views"], ["a","b"])
        self.assertNotIn("keyboard_shown", evidence)
        self.assertNotIn("popup_open", evidence)
        before = (self.folder/"case.json").read_bytes()
        attach(self.folder, self.prompts)
        self.assertEqual(before, (self.folder/"case.json").read_bytes())

    def test_top_only_completes_views_and_selected_minimum_still_applies(self):
        self.case["healthEvidence"] = {"page_top":["a"]}
        self.write_case()
        rules = json.loads(self.prompts.read_text())
        rules["items"][-1]["evidenceRequirements"][0]["min"] = 2
        self.prompts.write_text(json.dumps(rules))
        self.assertEqual(attach(self.folder,self.prompts)["healthItemIds"], ["UX-H-01","UX-H-03"])

    def test_unknown_role_rejected_and_no_absent_contract_role_created(self):
        self.case["healthEvidence"] = {"page_top":["a"], "typo_role":["b"]}
        self.write_case()
        with self.assertRaisesRegex(ValueError, "未定义证据角色"):
            attach(self.folder,self.prompts)
        self.case["healthEvidence"] = {"page_top":["a"]}
        self.write_case()
        rules = json.loads(self.prompts.read_text())
        for rule in rules["items"]:
            for req in rule["evidenceRequirements"]:
                if req["role"] == "page_views": req["role"] = "selected_version_views"
        self.prompts.write_text(json.dumps(rules))
        self.assertEqual(attach(self.folder,self.prompts)["healthItemIds"], ["UX-H-01"])
        self.assertNotIn("page_views",json.loads((self.folder/"case.json").read_text())["healthEvidence"])

    def test_unknown_missing_and_unsafe_evidence_rejected(self):
        for ids in (["missing"],["a","a"]):
            self.case["healthEvidence"]["page_views"]=ids
            self.write_case()
            with self.assertRaises(ValueError):select_health(self.folder,self.prompts)
        self.case["healthEvidence"]["page_views"]=["a"]
        self.write_case()
        (self.folder/"a.json").unlink()
        with self.assertRaises(ValueError):attach(self.folder,self.prompts)

    def test_health_fail_fails_case_but_preserves_adapt_recall_and_raw_usage(self):
        attach(self.folder,self.prompts)
        data=sample(("pass","fail","pass","pass"))
        for row,rid in zip(data["results"],["ADAPT-1","UX-H-01","UX-H-03","UX-H-06"]):row["item_id"]=rid
        source=self.root/"native.json"
        source.write_text(json.dumps(data))
        result=import_result(self.folder,source)
        self.assertEqual(result["adapt_summary"]["verdict"],"pass")
        self.assertEqual(result["health_summary"]["verdict"],"fail")
        from assets.hypium.report_builder import case_outcome
        self.assertEqual(case_outcome({"result":result})[0],"ux_fail")
        self.assertEqual(result["failed"],1)
        self.assertEqual((self.folder/"ux-judge-result.json").read_bytes(),source.read_bytes())
        self.assertEqual(sync_case(self.folder)["status"],"judging")
        result["execution_review"]={"items":[{"item_id":"UX-H-01","decision":"confirmed_fail","verdict":"fail","reason":"visible","evidence":["a.png"]}]}
        (self.folder/"result.json").write_text(json.dumps(result))
        self.assertEqual(sync_case(self.folder)["status"],"failed")
        report=collect_run_report(str(self.root))
        self.assertEqual(report["pass_rate"],100)
        self.assertEqual(report["health_summary"]["fail"],1)
        self.assertEqual(report["tokens_total"]["total_tokens"],5)
        from assets.hypium.report_builder import build_report
        html=build_report(str(self.root),"Mixed results")
        self.assertIn("附加 Health", html)
        # v2.2.143：用例维度口径（Adapt 行归类，Health 附加行不计）
        self.assertIn("Adapt 用例通过率", html)
        self.assertEqual(len(select_health(self.folder,self.prompts)[1]),3)

    def test_legacy_health_is_not_reclassified(self):
        rows=[{"item_id":"UX-H-01","verdict":"fail"}]
        self.assertEqual(partition({"results":rows}),(rows,[]))

    def test_adapt_fail_health_pass_and_missing_item_rejected(self):
        attach(self.folder,self.prompts)
        data=sample(("fail","pass","pass","pass"))
        for row,rid in zip(data["results"],["ADAPT-1","UX-H-01","UX-H-03","UX-H-06"]):row["item_id"]=rid
        source=self.root/"native.json"
        source.write_text(json.dumps(data))
        result=import_result(self.folder,source)
        self.assertEqual(result["adapt_summary"]["verdict"],"fail")
        self.assertEqual(result["health_summary"]["verdict"],"pass")
        from assets.hypium.report_builder import case_outcome
        self.assertEqual(case_outcome({"result":result})[0],"ux_fail")
        data=sample(("pass",))
        data["results"][0]["item_id"]="UX-H-01"
        source.write_text(json.dumps(data))
        with self.assertRaises(ValueError):import_result(self.folder,source)

    def test_health_blocked_blocks_case_without_changing_adapt_summary(self):
        attach(self.folder,self.prompts)
        data=sample(("pass","pass","pass","pass"))
        for row,rid in zip(data["results"],["ADAPT-1","UX-H-01","UX-H-03","UX-H-06"]):row["item_id"]=rid
        data["results"][1]["verdict"]="blocked"
        data.update(passed=3,blocked=1,success=False,judgment_status="blocked")
        source=self.root/"native.json"
        source.write_text(json.dumps(data))
        result=import_result(self.folder,source)
        self.assertEqual(result["health_summary"]["verdict"],"blocked")
        self.assertEqual(sync_case(self.folder)["status"],"blocked")
        from assets.hypium.report_builder import case_outcome
        self.assertEqual(case_outcome({"result":result})[0],"judgment_failure")

    def test_uses_selected_contract_minimum_and_no_filename_guess(self):
        rules=json.loads(self.prompts.read_text())
        rules["items"][-1]["evidenceRequirements"][0]["min"]=2
        self.prompts.write_text(json.dumps(rules))
        self.assertNotIn("UX-H-06",attach(self.folder,self.prompts)["healthItemIds"])
        self.case["healthEvidence"]={}
        self.write_case()
        self.assertEqual(attach(self.folder,self.prompts)["healthItemIds"],[])

    def test_optional_role_missing_or_overlapping_series_is_valid(self):
        rules = json.loads(self.prompts.read_text())
        rules["items"][1]["evidenceRequirements"].append({"role":"scroll_series", "min":0})
        self.prompts.write_text(json.dumps(rules))
        self.case["healthEvidence"].update(before_scroll=["a"], after_scroll=["b"])
        for series in (None, [], ["a", "b"]):
            with self.subTest(series=series):
                if series is None:
                    self.case["healthEvidence"].pop("scroll_series", None)
                else:
                    self.case["healthEvidence"]["scroll_series"] = series
                self.write_case()
                self.assertIn("UX-H-02", attach(self.folder,self.prompts)["healthItemIds"])
        self.case["healthEvidence"]["after_scroll"] = ["a"]
        self.write_case()
        self.assertIn("UX-H-02", attach(self.folder,self.prompts)["excluded"])

    def test_optional_role_does_not_replace_required_evidence(self):
        rules = json.loads(self.prompts.read_text())
        rules["items"][1]["evidenceRequirements"].append({"role":"scroll_series", "min":0})
        self.prompts.write_text(json.dumps(rules))
        self.case["healthEvidence"]["scroll_series"] = ["a", "b"]
        self.write_case()
        self.assertIn("UX-H-02", attach(self.folder,self.prompts)["excluded"])
        self.case["healthEvidence"]["scroll_series"] = ["missing"]
        self.write_case()
        with self.assertRaisesRegex(ValueError, "未知 capture ID"):
            attach(self.folder,self.prompts)

    def test_invalid_minimum_rejected_without_mutation(self):
        for minimum in (-1, True, 1.5, "0"):
            with self.subTest(minimum=minimum):
                rules = json.loads(self.prompts.read_text())
                rules["items"][1]["evidenceRequirements"][0]["min"] = minimum
                self.prompts.write_text(json.dumps(rules))
                before = (self.folder/"case.json").read_bytes()
                with self.assertRaisesRegex(ValueError, "无效证据契约"):
                    attach(self.folder,self.prompts)
                self.assertEqual(before, (self.folder/"case.json").read_bytes())

    def test_selector_does_not_change_adapt_even_with_result(self):
        before = (self.folder/'case.json').read_bytes()
        (self.folder/'result.json').write_text('{"results":[]}')
        marker, items, roles = select_health(self.folder, self.prompts)
        self.assertEqual(len(items),3)
        self.assertEqual((self.folder/'case.json').read_bytes(),before)
