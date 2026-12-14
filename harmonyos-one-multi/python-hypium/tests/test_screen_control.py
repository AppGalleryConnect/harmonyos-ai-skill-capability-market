import importlib.util
import io
import json
import subprocess
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from contextlib import redirect_stdout

spec = importlib.util.spec_from_file_location("screen_control", Path(__file__).resolve().parents[1]/"scripts/screen_control.py")
screen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(screen)


def power(state="AWAKE", timeout=-1):
    return f"Current State: {state} Reason: 0\nScreenOffTime: Timeout=30000ms OverrideTimeout={timeout}ms"


class ScreenControlTests(unittest.TestCase):
    def test_device_tabular_lock_state(self):
        for value, expected in (("false", False), ("true", True)):
            with patch.object(screen, "_shell", return_value=f" * screenLocked  \t\t{value}\t\t100"):
                self.assertEqual(screen._locked("sn"), expected)

    def test_effective_timeout_prefers_override(self):
        self.assertEqual(screen.parse_power_state(power())["screen_off_timeout_ms"], -1)
        self.assertEqual(screen.parse_power_state("Current State: AWAKE\nScreenOffTime: Timeout=30000ms")["screen_off_timeout_ms"], 30000)
        for text in ("", "permission denied", "Current State: AWAKE"):
            with self.assertRaisesRegex(RuntimeError, "UNKNOWN"):
                screen.parse_power_state(text)

    def test_already_awake_never_wakes_or_sleeps(self):
        with patch.object(screen,"_shell",side_effect=[power(),"screenLocked: false"]) as shell, patch.object(screen.time,"sleep") as sleep:
            self.assertFalse(screen.ensure_screen_awake("sn")["woke"])
            self.assertEqual(shell.call_count,2)
            self.assertTrue(all(call.args[0]=="sn" for call in shell.call_args_list))
            self.assertFalse(any("wakeup" in call.args for call in shell.call_args_list))
            sleep.assert_not_called()

    def test_off_wakes_once_and_checks_lock(self):
        with patch.object(screen,"_shell",side_effect=[power("SLEEP"),"ok",power(),"screenLocked=false"]) as shell:
            self.assertTrue(screen.ensure_screen_awake("sn")["woke"])
            self.assertEqual(sum("wakeup" in call.args for call in shell.call_args_list),1)

    def test_lock_and_unknown_are_errors_no_unlock(self):
        for lock in ("screenLocked:true", "unsupported service", "screenLocked:false screenLocked:true"):
            with patch.object(screen,"_shell",side_effect=[power(),lock]) as shell:
                with self.assertRaisesRegex(RuntimeError, "SCREEN_LOCK"):
                    screen.ensure_screen_awake("sn")
                self.assertEqual(shell.call_count,2)

    def test_wake_timeout_is_bounded(self):
        with patch.object(screen,"_shell",side_effect=[power("SLEEP"),"ok",power("SLEEP")]), patch.object(screen.time,"monotonic",side_effect=[0,4]):
            with self.assertRaisesRegex(RuntimeError,"WAKE_FAILED"):
                screen.ensure_screen_awake("sn",timeout=3)

    def test_setting_verified_by_readback(self):
        with patch.object(screen,"_shell",side_effect=[power(timeout=30000),"ok",power(),power(),"screenLocked:false"]) as shell:
            receipt=screen.set_screen_always_on("sn")
            self.assertTrue(receipt["always_on"])
            self.assertEqual(receipt["previous_timeout_ms"],30000)
            self.assertIn(("sn","power-shell","timeout","-o","-1"),[call.args for call in shell.call_args_list])
            self.assertFalse(any("setmode" in call.args for call in shell.call_args_list))

    def test_success_exit_without_effect_is_not_success(self):
        with patch.object(screen,"_shell",side_effect=[power(timeout=30000),"ok",power(timeout=30000)]):
            with self.assertRaisesRegex(RuntimeError,"ALWAYS_ON_FAILED"):
                screen.set_screen_always_on("sn")

    def test_idempotent_setting_does_not_repeat_command(self):
        with patch.object(screen,"_shell",side_effect=[power(),power(),power(),"screenLocked:false"]) as shell:
            self.assertTrue(screen.set_screen_always_on("sn")["always_on"])
            self.assertFalse(any("timeout" in call.args for call in shell.call_args_list))

    def test_transport_failure_and_explicit_device(self):
        with patch.object(screen.subprocess,"run",return_value=Mock(returncode=1,stderr="offline",stdout="")) as run:
            with self.assertRaisesRegex(RuntimeError,"offline"):
                screen.ensure_screen_awake("only-this-sn")
            self.assertEqual(run.call_args.args[0][:4],["hdc","-t","only-this-sn","shell"])
        with patch.object(screen.subprocess,"run") as run:
            with self.assertRaises(ValueError):screen.ensure_screen_awake(None)
            run.assert_not_called()

    def test_cli_error_and_json_receipt(self):
        with patch("sys.argv",["screen","--sn","one","--action","set-always-on"]), patch.object(screen,"set_screen_always_on",return_value={"always_on":True}), redirect_stdout(io.StringIO()) as output:
            screen.main()
        self.assertTrue(json.loads(output.getvalue())["always_on"])
        with patch("sys.argv",["screen","--sn","one","--action","ensure-awake"]), patch.object(screen,"ensure_screen_awake",side_effect=RuntimeError("SCREEN_LOCKED")), patch("sys.stderr",io.StringIO()):
            with self.assertRaises(SystemExit) as error:screen.main()
            self.assertEqual(error.exception.code,2)

    def test_display_size_takes_latest_entry(self):
        dms = ("[10-29 14:48:56.880]: screenId: 0 rotation: 0 width: 2560 height: 1600 type: UNSPECIFIED\n"
               "[10-29 15:03:22.329]: screenId: 0 rotation: 0 width: 3184 height: 2232 type: ROTATION_END\n")
        with patch.object(screen,"_shell",return_value=dms):
            self.assertEqual(screen._display_size("sn"),(3184,2232))

    def test_display_size_unknown_without_entries(self):
        with patch.object(screen,"_shell",return_value="no usable size lines"):
            with self.assertRaisesRegex(RuntimeError,"SCREEN_SIZE_UNKNOWN"):
                screen._display_size("sn")

    def test_wake_and_unlock_skips_gesture_when_unlocked(self):
        with patch.object(screen,"_shell",side_effect=[power(),"screenLocked: false"]) as shell:
            receipt=screen.wake_and_unlock("sn")
            self.assertFalse(receipt["unlocked"])
            self.assertEqual(receipt["attempts"],0)
            self.assertFalse(any("uitest" in call.args for call in shell.call_args_list))

    def test_wake_and_unlock_fling_opens_swipe_lock(self):
        with patch.object(screen,"_shell",side_effect=[power("SLEEP"),"ok",power()," * screenLocked  \ttrue\t\t100","[10-29 15:03:22.329]: screenId: 0 rotation: 0 width: 1000 height: 2000 type: UNSPECIFIED","ok"," * screenLocked  \ttrue\t\t100","screenLocked: false",power()]) as shell, patch.object(screen.time,"sleep"):
            receipt=screen.wake_and_unlock("sn")
            self.assertTrue(receipt["unlocked"])
            self.assertEqual(receipt["gesture"],"fling")
            self.assertEqual(receipt["attempts"],1)
            uitest_calls=[call.args for call in shell.call_args_list if "uitest" in call.args]
            self.assertEqual(len(uitest_calls),1)
            self.assertEqual(uitest_calls[0][:4],("sn","uitest","uiInput","fling"))
            self.assertEqual(uitest_calls[0][4:],("500","1840","500","160","3000","200"))

    def test_wake_and_unlock_credential_lock_raises_after_bounded_attempts(self):
        with patch.object(screen,"_shell",side_effect=[power(),"screenLocked: true","[10-29 15:03:22.329]: screenId: 0 rotation: 0 width: 1000 height: 2000 type: UNSPECIFIED","ok","screenLocked: true","ok","screenLocked: true"]), patch.object(screen.time,"monotonic",side_effect=[0,5,10,15]), patch.object(screen.time,"sleep"):
            with self.assertRaisesRegex(RuntimeError,"SCREEN_LOCKED"):
                screen.wake_and_unlock("sn")

    def test_cli_wake_and_unlock_receipt(self):
        with patch("sys.argv",["screen","--sn","one","--action","wake-and-unlock"]), patch.object(screen,"wake_and_unlock",return_value={"unlocked":True,"attempts":1,"gesture":"fling"}), redirect_stdout(io.StringIO()) as output:
            screen.main()
        receipt=json.loads(output.getvalue())
        self.assertTrue(receipt["unlocked"])
        self.assertEqual(receipt["gesture"],"fling")
