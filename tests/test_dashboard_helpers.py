"""Tests for the dashboard's display helpers (dashboard/helpers.js).

The JavaScript runs in Node if it is installed, otherwise in macOS's built-in JavaScriptCore
(osascript); with neither, these tests are skipped. No dependencies are installed.
Run with:  python -m unittest discover tests
"""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

HELPERS = (Path(__file__).resolve().parent.parent / "dashboard" / "helpers.js").read_text()

REPORT = {
    "verdict": {"decision": "rejected", "complete": True},
    "rules": [
        {"rule_id": "security_cert", "must_have": True, "met": True, "verdict": "pass",
         "quotes": [{"verified": True}, {"verified": True}]},
        {"rule_id": "uptime", "must_have": False, "met": False, "verdict": "partial", "quotes": [{"verified": True}]},
        {"rule_id": "data_handling", "must_have": True, "met": False, "verdict": "partial",
         "buyer_reason": "No regions named.", "quotes": [{"verified": True}, {"verified": False}]},
        {"rule_id": "pricing", "must_have": True, "met": False, "verdict": "fail", "quotes": []},
    ],
}


def run_js(body: str):
    """Evaluate helpers.js plus `body` (an expression) and return its JSON value."""
    script = f"{HELPERS}\nconst D = globalThis.Dash;\nconst RESULT = JSON.stringify({body});\n"
    if shutil.which("node"):
        out = subprocess.run(["node", "-e", script + "console.log(RESULT);"], capture_output=True, text=True, check=True)
    elif shutil.which("osascript"):
        out = subprocess.run(["osascript", "-l", "JavaScript", "-e", script + "RESULT;"],
                             capture_output=True, text=True, check=True)
    else:
        raise unittest.SkipTest("no JavaScript engine (node or osascript) available")
    return json.loads(out.stdout)


class DashboardHelpers(unittest.TestCase):
    def test_rule_name(self):
        self.assertEqual(run_js('D.ruleName("data_handling")'), "Data handling")

    def test_status_chips_pair_an_icon_with_text(self):
        statuses = run_js("""[
            D.ruleStatus({verdict: "pass", met: true}),
            D.ruleStatus({verdict: "partial", met: false}),
            D.ruleStatus({verdict: "fail", met: false}),
            D.ruleStatus({verdict: "pass", met: false}),
            D.ruleStatus({verdict: null, met: false})]""")
        self.assertEqual([s["label"] for s in statuses],
                         ["Met", "Partial · not met", "Not met", "Not met", "No verdict"])
        self.assertTrue(all(s["icon"] for s in statuses))

    def test_deciding_rule_is_the_first_unmet_must_have(self):
        report = json.dumps(REPORT)
        self.assertEqual(run_js(f"D.decidingRule({report}).rule_id"), "data_handling")
        passing = json.dumps({**REPORT, "verdict": {"decision": "shortlisted", "complete": True}})
        self.assertIsNone(run_js(f"D.decidingRule({passing})"))

    def test_deciding_sentence_uses_the_buyer_reason_and_never_mentions_rounds(self):
        sentence = run_js(f"D.decidingSentence({json.dumps(REPORT)})")
        self.assertEqual(sentence, "The buyer rejected this vendor on data handling, a must-have: No regions named.")
        self.assertNotIn("round", sentence.lower())

    def test_deciding_sentence_for_an_overruled_pass(self):
        report = {**REPORT, "rules": [{"rule_id": "pricing", "must_have": True, "met": False, "verdict": "pass",
                                       "buyer_reason": "Looks fine.", "quotes": [{"verified": False}]}]}
        sentence = run_js(f"D.decidingSentence({json.dumps(report)})")
        self.assertIn("none of the seller's quotes could be found", sentence)

    def test_quote_counts(self):
        self.assertEqual(run_js(f"D.quoteCounts({json.dumps(REPORT['rules'])})"), {"verified": 4, "total": 5})

    def test_run_counts_from_index(self):
        run = {"rules": {"a": {"must_have": True, "met": True}, "b": {"must_have": True, "met": False},
                         "c": {"must_have": False, "met": True}}}
        self.assertEqual(run_js(f"D.runCounts({json.dumps(run)})"),
                         {"mustMet": 1, "mustTotal": 2, "met": 2, "total": 3})

    def test_fixes_sort_must_haves_first_and_keep_order(self):
        fixes = [{"id": "a", "must_have": False}, {"id": "b", "must_have": True},
                 {"id": "c", "must_have": False}, {"id": "d", "must_have": True}]
        self.assertEqual(run_js(f"D.sortFixes({json.dumps(fixes)}).map(f => f.id)"), ["b", "d", "a", "c"])

    def test_parse_route(self):
        views = '["report", "evidence", "compare", "history"]'
        self.assertEqual(run_js(f'D.parseRoute("#evidence/20261024T200506Z_asana_7be356", {views})'),
                         {"view": "evidence", "runId": "20261024T200506Z_asana_7be356"})
        self.assertEqual(run_js(f'D.parseRoute("", {views})'), {"view": "report", "runId": None})
        self.assertEqual(run_js(f'D.parseRoute("#nonsense", {views})'), {"view": "report", "runId": None})


def step(sid, text="Step text."):
    return {"id": sid, "part": sid, "part_name": sid.title(), "text": text}


PLAN_REPORT = {
    "verdict": {"decision": "rejected", "complete": True},
    "rules": [{"rule_id": r, "verdict": v} for r, v in
              [("security_cert", "pass"), ("pricing", "fail"), ("data_handling", "partial"), ("uptime", "partial")]],
    "improvements": [
        {"rule_id": "security_cert", "must_have": True, "steps": [], "buyer_reason": "Fine."},
        {"rule_id": "pricing", "must_have": True, "steps": [step("p1", "Publish prices."), step("p2")], "buyer_reason": "No prices."},
        {"rule_id": "data_handling", "must_have": True, "steps": [step("d1")], "buyer_reason": "No regions."},
    ],
}
ALL_DECIDED = {"p1": {"status": "In plan"}, "p2": {"status": "Skipped", "skip_reason": "not_priority"},
               "d1": {"status": "In plan", "edited_text": "Name the EU region.", "note": "Legal agrees."}}


def plan_js(call, report=PLAN_REPORT, reviews=None):
    return run_js(f"D.{call}({json.dumps(report)}, {json.dumps(reviews or {})})")


class ImprovementPlan(unittest.TestCase):
    def test_legacy_statuses_count_as_undecided(self):
        decisions = run_js("""["Approved", "Rejected", "Edited", undefined].map(s => D.stepDecision({status: s}).status)""")
        self.assertEqual(decisions, ["To review"] * 4)
        progress = plan_js("reviewProgress", reviews={"p1": {"status": "Approved", "note": "kept"}})
        self.assertEqual((progress["decided"], progress["total"]), (0, 3))

    def test_progress_counts_per_gate(self):
        progress = plan_js("reviewProgress", reviews={"p1": {"status": "In plan"}})
        self.assertEqual(progress["gates"], [{"rule_id": "pricing", "decided": 1, "total": 2},
                                             {"rule_id": "data_handling", "decided": 0, "total": 1}])

    def test_not_ok_with_an_undecided_step(self):
        result = plan_js("canGeneratePlan", reviews={"p1": {"status": "In plan"}, "p2": {"status": "In plan"}})
        self.assertEqual(result, {"ok": False, "reason": "1 step still needs a decision."})

    def test_not_ok_when_a_skip_has_no_reason(self):
        reviews = {**ALL_DECIDED, "p2": {"status": "Skipped", "skip_reason": None}}
        self.assertFalse(plan_js("canGeneratePlan", reviews=reviews)["ok"])

    def test_edited_text_alone_is_not_a_decision(self):
        reviews = {**ALL_DECIDED, "d1": {"edited_text": "New words."}}
        self.assertFalse(plan_js("canGeneratePlan", reviews=reviews)["ok"])

    def test_ok_when_every_step_is_decided(self):
        self.assertEqual(plan_js("canGeneratePlan", reviews=ALL_DECIDED), {"ok": True, "reason": None})

    def test_ok_when_every_step_is_skipped(self):
        reviews = {s: {"status": "Skipped", "skip_reason": "already_published"} for s in ("p1", "p2", "d1")}
        self.assertTrue(plan_js("canGeneratePlan", reviews=reviews)["ok"])
        self.assertEqual(plan_js("planModel", reviews=reviews)["inPlan"], [])

    def test_not_ok_for_an_incomplete_run(self):
        report = {**PLAN_REPORT, "verdict": {"decision": "rejected", "complete": False}}
        result = plan_js("canGeneratePlan", report=report, reviews=ALL_DECIDED)
        self.assertEqual(result["reason"], "This run is incomplete. Re-run it before making a plan.")
        missing_verdict = {**PLAN_REPORT, "rules": PLAN_REPORT["rules"] + [{"rule_id": "x", "verdict": None}]}
        self.assertFalse(plan_js("canGeneratePlan", report=missing_verdict, reviews=ALL_DECIDED)["ok"])

    def test_not_ok_with_zero_steps(self):
        report = {**PLAN_REPORT, "improvements": [{"rule_id": "pricing", "must_have": True, "steps": []}]}
        self.assertEqual(plan_js("canGeneratePlan", report=report)["reason"],
                         "Nothing to plan: every must-have gate was met.")

    def test_plan_model_orders_must_haves_first_and_uses_edited_text(self):
        report = {**PLAN_REPORT, "improvements": [
            {"rule_id": "uptime", "must_have": False, "steps": [step("u1")]}] + PLAN_REPORT["improvements"]}
        reviews = {**ALL_DECIDED, "u1": {"status": "In plan"}}
        model = plan_js("planModel", report=report, reviews=reviews)
        self.assertEqual([g["rule_id"] for g in model["inPlan"]], ["pricing", "data_handling", "uptime"])
        self.assertEqual(model["order"], ["p1", "d1", "u1"])
        data = model["inPlan"][1]["steps"][0]
        self.assertEqual((data["text"], data["note"], data["number"]), ("Name the EU region.", "Legal agrees.", 1))
        self.assertEqual([(s["step_id"], s["skip_reason"]) for s in model["skipped"]], [("p2", "not_priority")])


if __name__ == "__main__":
    unittest.main()
