import unittest
from assets.hypium.execution_plan import build_plan

class PlanTests(unittest.TestCase):
    def case(self, cid, state="any", first=False):
        return dict(caseId=cid, preconditions=dict(firstLaunch=first, loginState=state, startAnchor=dict(type="onboarding" if first else "home", key="start"), availableStartAnchors=["onboarding" if first else "home"]))

    def test_stable_state_order_and_independent_first_launch(self):
        cases=[self.case("logged", "loggedIn"), self.case("any"), self.case("anon1", "anonymous"), self.case("first", "anonymous", True), self.case("anon2", "anonymous")]
        self.assertEqual([c["caseId"] for c in build_plan(cases, "firstLaunch")["cases"]], ["first", "anon1", "anon2", "any", "logged"])

    def test_missing_conflicting_and_duplicate_conditions_fail(self):
        for cases in [[dict(caseId="missing")], [self.case("same"), self.case("same")], [dict(self.case("conflict"), loginState="loggedIn")]]:
            with self.assertRaises(ValueError):
                build_plan(cases)

    def test_prefers_home_without_changing_login_state(self):
        case = self.case("login", "anonymous")
        pre = case["preconditions"]
        pre["startAnchor"]["type"] = "login"
        pre["availableStartAnchors"] = ["home", "login"]
        with self.assertRaisesRegex(ValueError, "优先home"):
            build_plan([case])
        pre["availableStartAnchors"] = ["login"]
        self.assertEqual(build_plan([case])["cases"][0]["preconditions"]["startAnchor"]["type"], "login")
        pre["loginState"] = "loggedIn"
        with self.assertRaisesRegex(ValueError, "已登录"):
            build_plan([case])

    def test_preserves_tested_onboarding_and_rejects_invalid_start(self):
        case = self.case("intro", "anonymous", True)
        self.assertEqual(build_plan([case])["cases"][0]["group"], "firstLaunch")
        case["preconditions"]["startAnchor"]["type"] = "home"
        case["preconditions"]["availableStartAnchors"] = ["home", "onboarding"]
        with self.assertRaisesRegex(ValueError, "保留onboarding"):
            build_plan([case])
        case = self.case("ordinary")
        case["preconditions"]["startAnchor"]["type"] = "onboarding"
        with self.assertRaisesRegex(ValueError, "普通用例"):
            build_plan([case])
        case["preconditions"]["startAnchor"]["type"] = "settings"
        with self.assertRaisesRegex(ValueError, "type必须"):
            build_plan([case])

    def test_logged_in_preserved_before_reset(self):
        cases=[self.case("intro", "anonymous", True), self.case("anon", "anonymous"), self.case("logged", "loggedIn"), self.case("neutral")]
        plan=build_plan(cases, "loggedIn")
        self.assertEqual([c["caseId"] for c in plan["cases"]], ["logged", "neutral", "intro", "anon"])
        self.assertEqual(plan["cases"][0]["prepare_actions"], [])
        self.assertEqual(plan["cases"][2]["prepare_actions"][0]["type"], "reset_app")
        self.assertTrue(plan["cases"][2]["prepare_actions"][0]["requires_confirmation"])
        self.assertNotIn("request_user_login", str(plan))

    def test_anonymous_reused_then_login_only_once(self):
        cases=[self.case("logged", "loggedIn"), self.case("intro", "anonymous", True), self.case("anon", "anonymous")]
        plan=build_plan(cases, "anonymous")
        self.assertEqual([c["caseId"] for c in plan["cases"]], ["anon", "intro", "logged"])
        self.assertEqual(plan["cases"][0]["prepare_actions"], [])
        self.assertEqual([a["type"] for a in plan["cases"][-1]["prepare_actions"]], ["complete_onboarding", "request_user_login"])

    def test_multiple_first_launch_cases_reset_each_time(self):
        plan=build_plan([self.case("first1", "anonymous", True), self.case("first2", "anonymous", True)], "firstLaunch")
        self.assertEqual(plan["cases"][0]["prepare_actions"], [])
        self.assertEqual(plan["cases"][1]["prepare_actions"][0]["type"], "reset_app")

    def test_logged_in_without_first_launch_uses_logout_not_reset(self):
        plan=build_plan([self.case("anon", "anonymous"), self.case("logged", "loggedIn")], "loggedIn")
        self.assertEqual(plan["cases"][1]["prepare_actions"][0]["type"], "logout")
        self.assertNotIn("reset_app", str(plan))

    def test_unknown_state_is_not_executable(self):
        plan=build_plan([self.case("first", "anonymous", True)], "unknown")
        self.assertTrue(plan["requires_state_observation"])
        with self.assertRaises(ValueError):
            build_plan([self.case("any")], "guessed")
