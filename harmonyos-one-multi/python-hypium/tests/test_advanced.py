import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from test_runtime import runtime

advanced = runtime._advanced

class AdvancedTests(unittest.TestCase):
    def setUp(self):
        # Shape/rotation tests isolate screen readiness; screen_control has its own tests.
        screen_patch = patch.object(runtime._screen, "ensure_screen_awake", return_value={"woke": False})
        screen_patch.start()
        self.addCleanup(screen_patch.stop)

    def test_stop_app_targets_selected_device_and_propagates_failure(self):
        with tempfile.TemporaryDirectory() as tmp:
            ops = self.ops(tmp)
            ops.device_sn = "authorized"
            ops.app_package = "test.bundle"
            with patch("subprocess.run", return_value=Mock(returncode=0, stdout="", stderr="")) as run:
                self.assertTrue(ops.stop_app())
                self.assertEqual(run.call_args.args[0], ["hdc", "-t", "authorized", "shell", "aa", "force-stop", "test.bundle"])
                self.assertEqual(run.call_args.kwargs["timeout"], 15)
            with patch("subprocess.run", return_value=Mock(returncode=1, stdout="", stderr="failed")):
                with self.assertRaises(RuntimeError):
                    ops.stop_app()

    DMS_FULL = """PhysicalFoldStatus: FOLD_STATE_EXPAND_WITH_SECOND_EXPAND
DisplayFoldStatus: FOLD_STATE_EXPAND_WITH_SECOND_EXPAND
FoldLockStatus: UNLOCKED
DisplayOrientation: 3
Bounds<L,T,W,H>: 0, 0, 3184, 2232,
CurrentCreaseRects<X, Y, W, H>: [0, 1008, 2232, 150]
                              [0, 2122, 2232, 150]
LiveCreaseRects<X, Y, W, H>: [1008, 0, 150, 2232]
                           [2122, 0, 150, 2232]
"""
    RS = """screen[0]: id=0, powerStatus=POWER_STATUS_ON, render resolution=2232x3184
screen[1]: id=5, powerStatus=POWER_STATUS_OFF, render resolution=1140x2442
foldScreenIds_ size is 2"""

    def test_trifold_full_needs_no_calibration_and_survives_missing_rs(self):
        for rs in (self.RS, ""):
            with self.subTest(rs_available=bool(rs)), patch.object(advanced, "hdc_shell", return_value=rs), patch.object(advanced, "dms_dump", return_value=self.DMS_FULL):
                state, screens = runtime.query_fold_state("selected")
                self.assertEqual(state, "full")
                self.assertEqual(len(screens), 2 if rs else 0)

    def test_already_full_needs_no_control_calibration_or_mutation(self):
        with tempfile.TemporaryDirectory() as tmp:
            ops=self.ops(tmp)
            ops.fold_state=Mock(return_value=("full",[]))
            ops.wake_device=Mock()
            with patch.object(advanced,"hdc_shell") as shell:
                self.assertTrue(ops.set_fold_state("full"))
            shell.assert_not_called()
            ops.wake_device.assert_not_called()
            ops.fold_state.return_value=("expanded",[])
            with patch.object(advanced,"hdc_shell") as shell:
                self.assertFalse(ops.set_fold_state("full"))
            shell.assert_not_called()

    def test_fold_query_preserves_normal_states_and_unknown(self):
        for physical, expected in [("FOLDED","folded"),("HALF_FOLD","half"),("EXPAND","expanded"),("NEW_UNKNOWN_STATE",None)]:
            with self.subTest(physical=physical), patch.object(advanced,"hdc_shell",return_value=""), patch.object(advanced,"dms_dump",return_value="PhysicalFoldStatus: "+physical):
                self.assertEqual(runtime.query_fold_state("selected")[0],expected)
        with patch.object(advanced,"hdc_shell",return_value=self.RS), patch.object(advanced,"dms_dump",return_value=""):
            self.assertEqual(runtime.query_fold_state("selected")[0],"expanded")

    def test_parse_original_trifold_state_and_both_crease_rects(self):
        state = runtime.parse_dms_state(self.DMS_FULL)
        self.assertEqual(state["physical_fold"],"FOLD_STATE_EXPAND_WITH_SECOND_EXPAND")
        self.assertEqual(state["display_fold"],state["physical_fold"])
        self.assertEqual(state["bounds"],(3184,2232))
        self.assertEqual(state["orientation"],3)
        self.assertEqual(state["live_crease_rects"],[(1008,0,150,2232),(2122,0,150,2232)])
        self.assertEqual(state["current_crease_rects"],[(0,1008,2232,150),(0,2122,2232,150)])
        self.assertTrue(all(value is None for value in runtime.parse_dms_state("").values()))

    def test_device_state_keeps_legacy_fields_and_adds_observations(self):
        with tempfile.TemporaryDirectory() as tmp:
            ops=self.ops(tmp)
            ops.driver.get_display_size.return_value=(3184,2232)
            ops.driver.get_display_rotation.return_value="ROTATION_0"
            with patch.object(advanced,"hdc_shell",return_value=self.RS), patch.object(advanced,"dms_dump",return_value=self.DMS_FULL) as dump, patch.object(advanced,"density_for",return_value=480):
                state=ops.device_state()
            self.assertEqual(state["fold_state"],"full")
            self.assertEqual(state["density"],480)
            self.assertEqual(state["orientation"],"landscape")
            self.assertEqual(state["dms"]["live_crease_rects"][0],(1008,0,150,2232))
            dump.assert_called_once_with("chosen-device")
            ops.driver.set_display_rotation.assert_not_called()


    def test_density_prefers_logical_dms_value(self):
        output = "DensityInCurResolution: 3.5\nDPI<X, Y>: 400.268, 405.145\nDensity: 2.75\r\n"
        with patch.object(advanced, "hdc_shell", return_value=output) as shell:
            self.assertEqual(advanced.read_density("selected"), 440)
        shell.assert_called_once_with("selected", ["hidumper", "-s", "DisplayManagerService", "-a", "-a"])

    def test_density_fallback_does_not_use_physical_dpi(self):
        for legacy in ("densityDpi[480]", "density=480"):
            with self.subTest(legacy=legacy), patch.object(advanced, "hdc_shell", side_effect=[
                "DPI<X, Y>: 400, 405\nDensityInCurResolution: 3.5", legacy,
            ]) as shell:
                self.assertEqual(advanced.read_density("selected"), 480)
                self.assertEqual(shell.call_args.args, ("selected", ["hidumper", "-s", "RenderService", "-a", "screen"]))

    def test_density_unknown_or_invalid_dms_falls_back(self):
        for output in ("", "Density: 0", "Density: -1", "Density: NaN", "Density: 2.75 garbage"):
            with self.subTest(output=output), patch.object(advanced, "hdc_shell", side_effect=[output, ""]):
                self.assertEqual(advanced.read_density("selected"), 0)

    def test_density_cache_uses_device_and_screen_size(self):
        with patch.object(advanced, "_DENSITY_CACHE", {}), patch.object(advanced, "read_density", side_effect=[440, 480, 320]) as read:
            self.assertEqual(advanced.density_for("a", 100, 200), 440)
            self.assertEqual(advanced.density_for("a", 200, 100), 440)
            self.assertEqual(advanced.density_for("a", 300, 200), 480)
            self.assertEqual(advanced.density_for("b", 100, 200), 320)
            self.assertEqual(read.call_count, 3)

    def ops(self, root, **kwargs):
        driver = Mock()
        driver.get_display_size.return_value = (1000, 2000)
        return runtime.HypiumOperations(driver, root, device_sn="chosen-device",
            app_package="chosen.bundle", app_ability="MainAbility", **kwargs)

    def test_restart_uses_selected_device_and_never_back(self):
        with tempfile.TemporaryDirectory() as tmp:
            ops = self.ops(tmp)
            ops.require_visible = Mock(side_effect=[None, {"attributes": {}}])
            with patch.object(advanced.subprocess, "run", return_value=Mock(returncode=0, stdout="success", stderr="")) as run:
                self.assertTrue(ops.reset_to_home(home_anchor_text="Home", anchor_timeout=0))
            self.assertEqual(run.call_count, 2)
            self.assertEqual(run.call_args.args[0], ["hdc", "-t", "chosen-device", "shell", "aa", "force-stop", "chosen.bundle"])
            self.assertEqual(ops.driver.start_app.call_count, 2)
            ops.driver.start_app.assert_called_with("chosen.bundle", "MainAbility")
            ops.driver.press_key.assert_not_called()

    def test_scroll_stops_at_stall_and_is_bounded_on_infinite_feed(self):
        with tempfile.TemporaryDirectory() as tmp:
            ops=self.ops(tmp); ops.swipe=Mock(return_value=True)
            ops._content_sig=Mock(return_value="same")
            seen=Mock()
            self.assertEqual(ops.scroll_to_edge("up", max_rounds=10, stable_n=2, on_screen=seen),2)
            self.assertEqual(seen.call_count,2)
            ops.swipe.reset_mock(); ops._content_sig=Mock(side_effect=["a","b","c","d"])
            self.assertEqual(ops.scroll_to_edge("up",max_rounds=3),3)
            self.assertEqual(ops.swipe.call_count,3)

    def test_verified_swipe_uses_anchor_and_bounds_retries(self):
        with tempfile.TemporaryDirectory() as tmp:
            ops=self.ops(tmp); ops.find_scroll_bounds=Mock(return_value={"x1":0,"y1":100,"x2":1000,"y2":1800})
            ops._swipe_start_y=Mock(return_value=1500); ops._content_sig=Mock(return_value="same")
            ops._tree_text_bounds=Mock(side_effect=[(500,550),(450,500)])
            self.assertTrue(ops.swipe_verified("up",anchor="Card"))
            self.assertEqual(ops.driver.swipe.call_count,1)
            ops.driver.swipe.reset_mock(); ops._tree_text_bounds=Mock(return_value=(500,550))
            self.assertFalse(ops.swipe_verified("up",anchor="Card",max_tries=2))
            self.assertEqual(ops.driver.swipe.call_count,2)

    def test_registry_is_explicit_and_isolated(self):
        with tempfile.TemporaryDirectory() as tmp:
            a=Path(tmp)/"a.json"; b=Path(tmp)/"b.json"
            a.write_text(json.dumps({"fold_control":{"service_id":"123","per_device":{"chosen-device":{"args":{"folded":"-custom"}}}}}))
            b.write_text(json.dumps({"fold_control":{"service_id":"456"}}))
            self.assertEqual(runtime.load_fold_cmd_config("chosen-device",registry_path=a)[0],"123")
            self.assertEqual(runtime.load_fold_cmd_config("chosen-device",registry_path=b)[0],"456")
            self.assertEqual(runtime.load_fold_cmd_config("chosen-device")[0],"4607")
            ops=self.ops(tmp,device_registry_path=a); ops.fold_state=Mock(side_effect=[("expanded",[]),("folded",[])])
            with patch.object(advanced,"hdc_shell",return_value="accepted") as shell, patch.object(advanced,"dms_dump",return_value=""):
                self.assertTrue(ops.set_fold_state("folded",timeout=1))
            shell.assert_called_with("chosen-device",["hidumper","-s","123","-a","-custom"])
            self.assertTrue(ops._fold_switched)

    def test_per_device_prefers_model_key_over_sn(self):
        with tempfile.TemporaryDirectory() as tmp:
            reg=Path(tmp)/"reg.json"
            reg.write_text(json.dumps({"fold_control":{"service_id":"4607","per_device":{
                "FAKE-MODEL":{"args":{"half":"-lf"},
                              "extra_forms":{"expanded":{"arg":"-lf","bounds":[2128,2232]}},
                              "confirm_aliases":{"half":["expanded"]}},
                "legacy-sn":{"args":{"folded":"-old"}}}}}))
            with patch.object(advanced,"_device_model",return_value="FAKE-MODEL"):
                _,args=runtime.load_fold_cmd_config("any-sn",registry_path=reg)
                self.assertEqual(args["half"],"-lf")
                extra=runtime.load_extra_forms_config("any-sn",registry_path=reg)
                self.assertEqual(extra["expanded"],{"arg":"-lf","bounds":(2128,2232),"exclude_dms_class":[]})
                self.assertEqual(runtime.load_confirm_aliases("any-sn",registry_path=reg),{"half":["expanded"]})
                self.assertEqual(runtime.load_full_form_config("any-sn",registry_path=reg),None)
            with patch.object(advanced,"_device_model",return_value="UNKNOWN-MODEL"):
                _,args=runtime.load_fold_cmd_config("legacy-sn",registry_path=reg)
                self.assertEqual(args["folded"],"-old")

    def test_half_fold_requires_confirmed_target(self):
        with tempfile.TemporaryDirectory() as tmp:
            ops=self.ops(tmp); ops.fold_state=Mock(side_effect=[("expanded",[]),("expanded",[])])
            with patch.object(advanced,"hdc_shell",return_value="accepted"),patch.object(advanced,"dms_dump",return_value=""):
                self.assertFalse(ops.set_fold_state("half",timeout=0))
            self.assertFalse(ops._fold_switched)

    def test_rotation_observation_and_policy_hook(self):
        with tempfile.TemporaryDirectory() as tmp:
            ops=self.ops(tmp,device_kind="phone")
            self.assertTrue(ops._rotation_allowed("ROTATION_90"))
            ops._read_display_aspect=Mock(return_value=(False,2000,1000,{}))
            self.assertTrue(ops.try_rotate("ROTATION_90"))
            ops.driver.set_display_rotation_enabled.assert_not_called()
            with self.assertRaises(ValueError): ops.try_rotate("bad")
            ops._read_display_aspect=Mock(return_value=(True,1000,2000,{}))
            ops._rotation_allowed=Mock(return_value=False)
            self.assertFalse(ops.try_rotate("ROTATION_90"))
            ops.driver.set_display_rotation_enabled.assert_not_called()

    def test_unconfirmed_rotation_recheck_is_not_success(self):
        with tempfile.TemporaryDirectory() as tmp:
            ops=self.ops(tmp,device_kind="tablet")
            ops._exec_rotation_step=Mock(side_effect=[([],False,2000,1000,{}),([],True,1000,2000,{})])
            ops._read_display_aspect=Mock(return_value=(None,0,0,{}))
            self.assertFalse(ops._rotation_table_path(False))

    XT2_OPEN_REG={"fold_control":{"service_id":"4607","per_device":{"chosen-device":{
        "full_form":{"arg":"-g","panel_dims":[2232,3184]},
        "extra_forms":{"folded":{"arg":"-m","bounds":[1140,2442]},
                       "expanded":{"arg":"-lf","bounds":[2128,2232]}}}}}}

    @staticmethod
    def _dms_full_open(size):
        return ("PhysicalFoldStatus: FOLD_STATE_EXPAND_WITH_SECOND_EXPAND\n"
                "DisplayOrientation: 0\nBounds<L,T,W,H>: 0, 0, %d, %d,\n"%size)

    def test_physically_full_open_reports_window_semantics(self):
        with tempfile.TemporaryDirectory() as tmp:
            reg=Path(tmp)/"reg.json";reg.write_text(json.dumps(self.XT2_OPEN_REG))
            for size,expected in [((1140,2442),"folded"),((2128,2232),"expanded"),
                                   ((2232,3184),"full"),((3184,2232),"full"),((1136,2232),"full")]:
                with self.subTest(size=size),patch.object(advanced,"hdc_shell",return_value=""),\
                     patch.object(advanced,"dms_dump",return_value=self._dms_full_open(size)):
                    self.assertEqual(advanced.query_device_form("chosen-device",registry_path=reg)["fold_state"],expected)

    def test_physically_full_open_without_full_form_config_stays_full(self):
        with tempfile.TemporaryDirectory() as tmp:
            reg=Path(tmp)/"reg.json"
            reg.write_text(json.dumps({"fold_control":{"per_device":{"chosen-device":{
                "extra_forms":{"folded":{"arg":"-m","bounds":[1140,2442]}}}}}}))
            with patch.object(advanced,"hdc_shell",return_value=""),\
                 patch.object(advanced,"dms_dump",return_value=self._dms_full_open((1140,2442))):
                self.assertEqual(advanced.query_device_form("chosen-device",registry_path=reg)["fold_state"],"full")

    def test_set_fold_state_accepts_display_window_on_physically_full_device(self):
        with tempfile.TemporaryDirectory() as tmp:
            reg=Path(tmp)/"reg.json";reg.write_text(json.dumps(self.XT2_OPEN_REG))
            ops=self.ops(tmp,device_registry_path=reg)
            ops.wake_device=Mock()
            def shell(sn,args,timeout=10):
                return "ok" if "-m" in args else ""
            with patch.object(advanced,"hdc_shell",side_effect=shell),\
                 patch.object(advanced,"dms_dump",side_effect=[self._dms_full_open((3184,2232)),
                                                              self._dms_full_open((1140,2442))]):
                self.assertTrue(ops.set_fold_state("folded",timeout=1))
            self.assertTrue(ops._fold_switched)

if __name__=="__main__":unittest.main()
