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
        self.assertEqual(run_js('D.ruleName("data_handling")'), "Data Handling")

    def test_title_case(self):
        cases = {
            "follow-up": "Follow-Up",
            "state-of-the-art": "State-of-the-Art",
            "draft · needs marketer approval": "Draft · Needs Marketer Approval",
            "what to fix": "What to Fix",
            "how it did, rule by rule": "How It Did, Rule by Rule",
            "buyer's note (model text)": "Buyer's Note (Model Text)",
            "get shortlisted by ai buyers": "Get Shortlisted by AI Buyers",
            "generate plan pdf": "Generate Plan PDF",
            "run id": "Run ID",
            "the plan to": "The Plan To",
        }
        self.assertEqual(run_js(f"{json.dumps(list(cases))}.map(D.titleCase)"), list(cases.values()))

    def test_verdict_words(self):
        self.assertEqual(run_js('["rejected", "shortlisted"].map(D.verdictWord)'), ["Off the Shortlist", "On the Shortlist"])
        self.assertEqual(run_js('["rejected", "shortlisted"].map(D.verdictLabel)'), ["Off the Shortlist", "On the Shortlist"])

    def test_status_chips_pair_an_icon_with_text(self):
        statuses = run_js("""[
            D.ruleStatus({verdict: "pass", met: true}),
            D.ruleStatus({verdict: "partial", met: false}),
            D.ruleStatus({verdict: "fail", met: false}),
            D.ruleStatus({verdict: "pass", met: false}),
            D.ruleStatus({verdict: null, met: false})]""")
        self.assertEqual([s["label"] for s in statuses],
                         ["Met", "Incomplete", "Not Met", "Not Met", "No Verdict"])
        self.assertTrue(all(s["icon"] for s in statuses))

    def test_deciding_rule_is_the_first_unmet_required_gate(self):
        report = json.dumps(REPORT)
        self.assertEqual(run_js(f"D.decidingRule({report}).rule_id"), "data_handling")
        passing = json.dumps({**REPORT, "verdict": {"decision": "shortlisted", "complete": True}})
        self.assertIsNone(run_js(f"D.decidingRule({passing})"))

    def test_deciding_rule_skips_a_knockout_whose_knockout_piece_is_met(self):
        report = json.dumps({"verdict": {"decision": "rejected", "complete": True, "gaps": ["c3"]}, "rules": [
            {"rule_id": "c3", "knockout": True, "must_have": True, "met": False, "knockout_piece_met": True},
            {"rule_id": "f1", "knockout": True, "must_have": True, "met": False, "knockout_piece_met": False}]})
        self.assertEqual(run_js(f"D.decidingRule({report}).rule_id"), "f1")

    def test_deciding_sentence_uses_the_buyer_reason_and_never_mentions_rounds(self):
        sentence = run_js(f"D.decidingSentence({json.dumps(REPORT)})")
        self.assertEqual(sentence, "The buyer rejected this vendor on data handling, a required gate: No regions named.")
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
                         {"view": "evidence", "runId": "20261024T200506Z_asana_7be356", "anchor": None})
        self.assertEqual(run_js(f'D.parseRoute("#evidence/run1/data_handling", {views})'),
                         {"view": "evidence", "runId": "run1", "anchor": "data_handling"})
        self.assertEqual(run_js(f'D.parseRoute("", {views})'), {"view": "report", "runId": None, "anchor": None})
        self.assertEqual(run_js(f'D.parseRoute("#nonsense", {views})'), {"view": "report", "runId": None, "anchor": None})

    def test_rule_groups_put_the_deciding_rule_first(self):
        groups = run_js(f"D.ruleGroups({json.dumps(REPORT)})")
        self.assertEqual([r["rule_id"] for r in groups["must"]], ["data_handling", "security_cert", "pricing"])
        self.assertEqual([r["rule_id"] for r in groups["nice"]], ["uptime"])
        self.assertEqual((groups["mustMet"], groups["niceMet"], groups["deciding"]), (1, 0, "data_handling"))

    def test_rule_groups_use_the_canonical_order_when_the_vendor_passes(self):
        passing = {**REPORT, "verdict": {"decision": "shortlisted", "complete": True}}
        groups = run_js(f"D.ruleGroups({json.dumps(passing)})")
        self.assertEqual([r["rule_id"] for r in groups["must"]], ["data_handling", "security_cert", "pricing"])
        self.assertIsNone(groups["deciding"])

    def test_site_name_drops_protocol_www_and_trailing_slash(self):
        self.assertEqual(run_js('D.siteName(" https://www.asana.com/ ")'), "asana.com")
        self.assertEqual(run_js('D.siteName("http://monday.com/pricing/")'), "monday.com/pricing")
        self.assertEqual(run_js('D.siteName("smartsheet.com")'), "smartsheet.com")

    def test_page_name_hides_the_file_path(self):
        self.assertEqual(run_js('D.pageName("pages/trust_center.md")'), "Trust Center page")
        self.assertEqual(run_js('D.pageName("pages/pricing.md#3")'), "Pricing page")

    def test_gate_order_and_labels(self):
        self.assertEqual(run_js("D.GROUP_LABELS"), {"must": "Required", "nice": "Preferred"})
        rules = [{"rule_id": x} for x in ["security_cert", "pricing", "integration_docs", "uptime", "data_handling", "other"]]
        self.assertEqual([r["rule_id"] for r in run_js(f"D.byGateOrder({json.dumps(rules)})")],
                         ["data_handling", "security_cert", "pricing", "integration_docs", "uptime", "other"])

    def test_verdict_summary(self):
        self.assertEqual(run_js(f"D.verdictSummary({json.dumps(REPORT)})"),
                         {"chip": {"key": "not-met", "label": "Failed a Required Gate"},
                          "sentence": "Deciding rule: Data Handling."})
        passing = {**REPORT, "verdict": {"decision": "shortlisted", "complete": True}}
        self.assertEqual(run_js(f"D.verdictSummary({json.dumps(passing)})")["chip"],
                         {"key": "met", "label": "Every Required Gate Met"})
        incomplete = {**REPORT, "verdict": {"decision": "rejected", "complete": False}}
        self.assertEqual(run_js(f"D.verdictSummary({json.dumps(incomplete)})")["chip"]["label"], "Run Incomplete")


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


class Money(unittest.TestCase):
    def test_rounds_up_to_the_cent_with_two_decimals(self):
        got = run_js('[0.3191, 0.3, 0.32, 0.1 + 0.2, 1234.561, 5000, 0.001].map(D.money)')
        self.assertEqual(got, ["$0.32", "$0.30", "$0.32", "$0.30", "$1,234.57", "$5,000.00", "$0.01"])


class ImprovementPlan(unittest.TestCase):
    def test_gates_without_steps_join_the_plan_as_one_line_in_gate_order(self):
        reviews = {**ALL_DECIDED, "gate:uptime": {"status": "In plan"}, "gate:security_cert": {"status": "In plan"},
                   "gate:pricing": {"status": "In plan"}}  # pricing has steps, so its gate key is ignored
        model = plan_js("planModel", reviews=reviews)
        self.assertEqual([(g["rule_id"], g["kind"]) for g in model["inPlan"]],
                         [("data_handling", "steps"), ("security_cert", "line"), ("pricing", "steps"), ("uptime", "line")])
        self.assertEqual(model["order"], ["d1", "p1"])  # lines add no steps

    def test_a_plan_of_only_gate_lines_can_be_generated(self):
        report = {**PLAN_REPORT, "improvements": [{"rule_id": "security_cert", "must_have": True, "steps": []}]}
        self.assertFalse(plan_js("canGeneratePlan", report=report)["ok"])
        self.assertTrue(plan_js("canGeneratePlan", report=report, reviews={"gate:uptime": {"status": "In plan"}})["ok"])

    def test_legacy_statuses_count_as_undecided(self):
        decisions = run_js("""["Approved", "Rejected", "Edited", undefined].map(s => D.stepDecision({status: s}).status)""")
        self.assertEqual(decisions, ["To review"] * 4)
        progress = plan_js("reviewProgress", reviews={"p1": {"status": "Approved", "note": "kept"}})
        self.assertEqual((progress["decided"], progress["total"]), (0, 3))

    def test_progress_counts_per_gate(self):
        progress = plan_js("reviewProgress", reviews={"p1": {"status": "In plan"}})
        self.assertEqual(progress["gates"], [{"rule_id": "data_handling", "decided": 0, "total": 1},
                                             {"rule_id": "pricing", "decided": 1, "total": 2}])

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
                         "Nothing to plan: every required gate was met.")

    def test_plan_model_uses_the_canonical_order_and_edited_text(self):
        report = {**PLAN_REPORT, "improvements": [
            {"rule_id": "uptime", "must_have": False, "steps": [step("u1")]}] + PLAN_REPORT["improvements"]}
        reviews = {**ALL_DECIDED, "u1": {"status": "In plan"}}
        model = plan_js("planModel", report=report, reviews=reviews)
        self.assertEqual([g["rule_id"] for g in model["inPlan"]], ["data_handling", "pricing", "uptime"])
        self.assertEqual(model["order"], ["d1", "p1", "u1"])
        data = model["inPlan"][0]["steps"][0]
        self.assertEqual((data["text"], data["note"], data["number"]), ("Name the EU region.", "Legal agrees.", 1))
        self.assertEqual([(s["step_id"], s["skip_reason"]) for s in model["skipped"]], [("p2", "not_priority")])

    def test_regulated_plan_follows_the_report_rule_order_with_line_gates_in_place(self):
        # Regulated rule ids aren't in GATE_ORDER: Required before Preferred, each in the report's rule order, and a
        # gate added whole (C1, no steps) sits in its place, not after the gates with steps.
        report = {"verdict": {"decision": "rejected", "complete": True},
                  "rules": [{"rule_id": r, "must_have": m, "verdict": "fail"} for r, m in
                            [("c1_vertical_fit", True), ("c5_encryption", True), ("f1_pci_dss", True), ("c12_pricing_clarity", False)]],
                  "improvements": [{"rule_id": "c5_encryption", "must_have": True, "steps": [step("e1")]},
                                   {"rule_id": "f1_pci_dss", "must_have": True, "steps": [step("f1")]}]}
        reviews = {"e1": {"status": "In plan"}, "f1": {"status": "In plan"},
                   "gate:c12_pricing_clarity": {"status": "In plan"}, "gate:c1_vertical_fit": {"status": "In plan"}}
        model = plan_js("planModel", report=report, reviews=reviews)
        self.assertEqual([g["rule_id"] for g in model["inPlan"]],
                         ["c1_vertical_fit", "c5_encryption", "f1_pci_dss", "c12_pricing_clarity"])



def index_run(folder, decision, must_met, must_total, met, total, verdict="pass", when="2026-10-24T20:00:00"):
    """An index.json run entry with the given counts."""
    rules = {}
    for i in range(total):
        must = i < must_total
        hit = (i < must_met) if must else (i - must_total < met - must_met)
        rules[f"r{i}"] = {"must_have": must, "met": hit, "verdict": verdict if i == 0 else "pass"}
    return {"run_id": f"{folder}-{when}", "vendor": folder.title(), "vendor_folder": folder,
            "timestamp": when, "decision": decision, "rules": rules}


def rank_js(runs, vendors=()):
    return run_js(f"D.rankVendors({json.dumps({'runs': runs, 'vendors': list(vendors)})})")


class Ranking(unittest.TestCase):
    def test_orders_by_verdict_then_must_haves_then_rules(self):
        result = rank_js([
            index_run("alpha", "rejected", 2, 3, 4, 5),
            index_run("beta", "shortlisted", 3, 3, 3, 5),
            index_run("gamma", "rejected", 2, 3, 2, 5),
            index_run("delta", "rejected", 1, 3, 5, 5),
        ])
        self.assertTrue(result["ranked"])
        self.assertEqual([(e["folder"], e["rank"]) for e in result["entries"]],
                         [("beta", 1), ("alpha", 2), ("gamma", 3), ("delta", 4)])

    def test_ties_share_a_rank(self):
        result = rank_js([
            index_run("a", "shortlisted", 3, 3, 5, 5),
            index_run("b", "rejected", 2, 3, 3, 5),
            index_run("c", "rejected", 2, 3, 3, 5),
            index_run("d", "rejected", 1, 3, 1, 5),
        ])
        self.assertEqual([e["rank"] for e in result["entries"]], [1, 2, 2, 4])
        self.assertEqual([e["tied"] for e in result["entries"]], [False, True, True, False])

    def test_practice_vendor_and_incomplete_runs_are_left_out(self):
        result = rank_js([
            index_run("asana", "rejected", 2, 3, 3, 5),
            index_run("monday", "shortlisted", 3, 3, 5, 5),
            index_run("teamwork", "rejected", 1, 3, 1, 5, verdict=None),
            index_run("smartsheet", "rejected", 1, 3, 2, 5),
        ], vendors=[{"folder": "monday", "role": "practice"}])
        self.assertEqual([e["folder"] for e in result["entries"]], ["asana", "smartsheet"])

    def test_only_the_latest_run_per_vendor_counts(self):
        result = rank_js([
            index_run("asana", "rejected", 1, 3, 1, 5, when="2026-10-25T10:00:00"),   # newest first
            index_run("asana", "shortlisted", 3, 3, 5, 5, when="2026-10-24T10:00:00"),
            index_run("smartsheet", "rejected", 2, 3, 2, 5),
        ])
        self.assertEqual([(e["folder"], e["mustMet"]) for e in result["entries"]], [("smartsheet", 2), ("asana", 1)])

    def test_one_qualifying_vendor_is_not_ranked(self):
        result = rank_js([index_run("asana", "rejected", 2, 3, 3, 5)])
        self.assertFalse(result["ranked"])
        self.assertEqual(result["total"], 1)

    def test_standings_order_ranked_then_unranked_then_practice(self):
        index = {"runs": [
            index_run("asana", "rejected", 2, 3, 3, 5),
            index_run("teamwork", "shortlisted", 3, 3, 5, 5),
            index_run("monday", "shortlisted", 3, 3, 5, 5),
            index_run("smartsheet", "rejected", 1, 3, 1, 5, verdict=None),
        ], "vendors": [
            {"folder": "asana", "name": "Asana", "role": "test"},
            {"folder": "monday", "name": "monday.com", "role": "practice"},
            {"folder": "smartsheet", "name": "Smartsheet", "role": "test"},
            {"folder": "teamwork", "name": "Teamwork.com", "role": "test"},
            {"folder": "workfront", "name": "Adobe Workfront", "role": "test"},
        ]}
        rows = run_js(f"D.standings({json.dumps(index)})")
        self.assertEqual([(r["folder"], r["rank"]) for r in rows],
                         [("teamwork", 1), ("asana", 2), ("smartsheet", None), ("workfront", None), ("monday", None)])
        self.assertIsNone(rows[3]["run"])

    def test_standings_without_a_ranking_show_no_ranks(self):
        index = {"runs": [index_run("asana", "rejected", 2, 3, 3, 5)],
                 "vendors": [{"folder": "teamwork", "name": "Teamwork.com", "role": "test"},
                             {"folder": "asana", "name": "Asana", "role": "test"}]}
        rows = run_js(f"D.standings({json.dumps(index)})")
        self.assertEqual([(r["folder"], r["rank"]) for r in rows], [("asana", None), ("teamwork", None)])

    def test_ordinals(self):
        self.assertEqual(run_js("[1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(D.ordinal)"),
                         ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th"])



class RulebookV03(unittest.TestCase):
    """Tiers, the with-gaps verdict and rulebook scoping (rulebook v0.3)."""

    def test_rule_names_keep_acronyms(self):
        names = run_js('["f2_soc_1_type_ii", "h1_business_associate_agreement", "c9_ai_and_customer_data", "h2_hipaa_scope"].map(D.ruleName)')
        self.assertEqual(names, ["F2 SOC 1 Type II", "H1 Business Associate Agreement", "C9 AI and Customer Data", "H2 HIPAA Scope"])

    def test_with_gaps_verdict_words(self):
        self.assertEqual(run_js('[D.verdictWord("shortlisted_with_gaps"), D.verdictLabel("shortlisted_with_gaps")]'),
                         ["On the Shortlist, With Gaps", "On the Shortlist, With Gaps"])

    def test_deciding_rule_is_the_first_knockout_not_met(self):
        report = {"verdict": {"decision": "rejected", "complete": True}, "rules": [
            {"rule_id": "c4_data_handling", "must_have": True, "knockout": False, "met": False, "verdict": "partial"},
            {"rule_id": "h1_business_associate_agreement", "must_have": True, "knockout": True, "met": False,
             "verdict": "fail", "buyer_reason": "No BAA statement."}]}
        got = run_js(f"[D.decidingRule({json.dumps(report)}).rule_id, D.decidingSentence({json.dumps(report)})]")
        self.assertEqual(got[0], "h1_business_associate_agreement")
        self.assertIn("a dealbreaker gate", got[1])

    def test_with_gaps_sentence_names_the_gaps(self):
        report = {"verdict": {"decision": "shortlisted_with_gaps", "complete": True}, "rules": [
            {"rule_id": "c3_security_audit", "must_have": True, "knockout": True, "met": True, "verdict": "pass"},
            {"rule_id": "c5_encryption", "must_have": True, "knockout": False, "met": False, "verdict": "partial"}]}
        self.assertIn("C5 Encryption", run_js(f"D.decidingSentence({json.dumps(report)})"))
        self.assertEqual(run_js(f"D.verdictSummary({json.dumps(report)}).sentence"), "Gaps to fix: C5 Encryption.")

    def test_scope_index_keeps_one_rulebook(self):
        index = {"rules": [{"id": "pricing"}],
                 "rulebooks": {"base.yaml": [{"id": "pricing"}], "reg.yaml": [{"id": "c1_vertical_fit"}]},
                 "vendors": [{"folder": "asana", "rulebook": "base.yaml"}, {"folder": "acme", "rulebook": "reg.yaml"}],
                 "runs": [{"run_id": "1", "vendor_folder": "asana", "rulebook": "base.yaml", "rules": {}},
                          {"run_id": "2", "vendor_folder": "acme", "rulebook": "reg.yaml", "rules": {}}]}
        got = run_js(f'(() => {{ const s = D.scopeIndex({json.dumps(index)}, "reg.yaml"); '
                     f'return [s.runs.map((r) => r.run_id), s.vendors.map((v) => v.folder), s.rules.map((r) => r.id)]; }})()')
        self.assertEqual(got, [["2"], ["acme"], ["c1_vertical_fit"]])

    def test_ranking_puts_with_gaps_between_passes_and_rejected(self):
        index = {"vendors": [{"folder": f, "role": "test"} for f in "abc"], "runs": [
            {"run_id": "a1", "vendor": "A", "vendor_folder": "a", "decision": "rejected", "rules": {"x": {"must_have": True, "met": True, "verdict": "pass"}}},
            {"run_id": "b1", "vendor": "B", "vendor_folder": "b", "decision": "shortlisted_with_gaps", "rules": {"x": {"must_have": True, "met": False, "verdict": "partial"}}},
            {"run_id": "c1", "vendor": "C", "vendor_folder": "c", "decision": "shortlisted", "rules": {"x": {"must_have": True, "met": True, "verdict": "pass"}}}]}
        self.assertEqual(run_js(f"D.rankVendors({json.dumps(index)}).entries.map((e) => e.folder)"), ["c", "b", "a"])


class Scorecard(unittest.TestCase):
    def rule(self, met, must_have=True, knockout=False, verdict=None):
        return {"met": met, "must_have": must_have, "knockout": knockout, "verdict": verdict or ("pass" if met else "partial")}

    def texts(self, run):
        card = run_js(f"D.scorecard({json.dumps(run)})")
        return None if card is None else [g["text"] for g in card]

    def test_counts_in_order(self):
        run = {"rulebook": "config/rulebooks/regulated_v0.4.yaml", "rules": {
            "p1": self.rule(False, must_have=False), "r1": self.rule(True), "k1": self.rule(True, knockout=True),
            "r2": self.rule(False), "p2": self.rule(False, must_have=False, verdict="fail"), "k2": self.rule(False, knockout=True)}}
        self.assertEqual(self.texts(run), ["Dealbreakers 1 of 2", "Other Required 1 of 2", "Preferred 0 of 2"])

    def test_partial_counts_as_not_met_and_empty_groups_are_left_out(self):
        run = {"rulebook": {"path": "config/rulebooks/regulated_v0.4.yaml", "version": "0.4"},
               "rules": [{"rule_id": "k", **self.rule(False, knockout=True, verdict="partial")}]}
        self.assertEqual(self.texts(run), ["Dealbreakers 0 of 1"])

    def test_original_rulebook_runs_get_no_counts(self):
        by_id = {"rulebook": "config/rulebooks/baseline_v0.1.yaml", "rules": {"x": self.rule(True, knockout=True)}}
        no_id = {"rules": {"x": {"met": True, "must_have": True, "verdict": "pass"}}}  # no knockout field: pre-tier run
        self.assertIsNone(self.texts(by_id))
        self.assertIsNone(self.texts(no_id))

    def test_no_id_with_a_knockout_gate_gets_counts(self):
        self.assertEqual(self.texts({"rules": {"x": self.rule(True, knockout=True)}}), ["Dealbreakers 1 of 1"])


class MethodsPage(unittest.TestCase):
    def test_methods_model_uses_the_methods_rulebook_and_its_copy(self):
        index = {"rules": [{"id": "pricing", "must_have": True}], "methods_rulebook": "reg.yaml", "rulebooks": {"reg.yaml": [
            {"id": "h1_business_associate_agreement", "name": "Business associate agreement", "must_have": True, "knockout": True,
             "question": "Will you sign a BAA?", "methods": {"headline": "Will you sign a business associate agreement?",
                                                            "looks": ["A plain statement."], "short": "No BAA.", "note": "Healthcare only."}},
            {"id": "c13_uptime", "name": "Uptime", "must_have": False, "knockout": False, "question": "What uptime?"}]}}
        m = run_js(f"D.methodsModel({json.dumps(index)})")
        self.assertEqual([g["name"] for g in m["must"]], ["Business Associate Agreement"])
        self.assertTrue(m["must"][0]["knockout"])
        self.assertEqual(m["must"][0]["headline"], "Will you sign a business associate agreement?")
        self.assertEqual(m["nice"][0]["headline"], "What uptime?")  # no copy: falls back to the question

if __name__ == "__main__":
    unittest.main()
