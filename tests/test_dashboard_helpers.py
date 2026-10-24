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


if __name__ == "__main__":
    unittest.main()
