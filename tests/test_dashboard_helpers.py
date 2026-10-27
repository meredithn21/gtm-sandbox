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
        self.assertEqual(run_js('["rejected", "shortlisted"].map(D.verdictWord)'), ["Not Met", "Passes"])
        self.assertEqual(run_js('["rejected", "shortlisted"].map(D.verdictLabel)'), ["Does Not Pass", "Passes"])

    def test_status_chips_pair_an_icon_with_text(self):
        statuses = run_js("""[
            D.ruleStatus({verdict: "pass", met: true}),
            D.ruleStatus({verdict: "partial", met: false}),
            D.ruleStatus({verdict: "fail", met: false}),
            D.ruleStatus({verdict: "pass", met: false}),
            D.ruleStatus({verdict: null, met: false})]""")
        self.assertEqual([s["label"] for s in statuses],
                         ["Met", "Partial", "Not Met", "Not Met", "No Verdict"])
        self.assertTrue(all(s["icon"] for s in statuses))

    def test_deciding_rule_is_the_first_unmet_required_gate(self):
        report = json.dumps(REPORT)
        self.assertEqual(run_js(f"D.decidingRule({report}).rule_id"), "data_handling")
        passing = json.dumps({**REPORT, "verdict": {"decision": "shortlisted", "complete": True}})
        self.assertIsNone(run_js(f"D.decidingRule({passing})"))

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
        self.assertEqual(run_js("D.GROUP_LABELS"), {"must": "Required", "nice": "Preferred", "industry": "Industry-Specific"})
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


if __name__ == "__main__":
    unittest.main()


# ---------- Buyer-side Results ----------

BUYER_INDEX = {
    "rules": [{"id": i, "must_have": m} for i, m in [("security_cert", True), ("pricing", True), ("integration_docs", False),
                                                       ("uptime", False), ("data_handling", True)]],
    "buyer_requirements": [
        {"id": "trust_center", "name": "Public trust center", "tier": "preferred", "plain": "a public trust center",
         "question": "Do you publish a public trust center?"},
        {"id": "status_page", "name": "Public status page", "tier": "preferred", "plain": "a public status page",
         "question": "Do you publish a status page?"},
        {"id": "health_agreement", "name": "Signs a health agreement", "tier": "industry", "plain": "a health agreement",
         "question": "Will you sign one?"},
    ],
    "verdict_rule": {"eligible_when_all_met": "required", "rank_eligible_by": ["preferred", "industry"],
                     "rank_others_by": ["required", "preferred", "industry"]},
}


def vendor(name, statuses, missing=None):
    """A vendor with one run: statuses maps gate id -> 'pass' | 'partial' | 'fail'."""
    rules = [{"rule_id": g, "verdict": v, "met": v == "pass", "quotes": [], "published": True} for g, v in statuses.items()]
    improvements = [{"rule_id": g, "missing_parts": parts} for g, parts in (missing or {}).items()]
    return {"folder": name.lower(), "name": name, "report": {"rules": rules, "improvements": improvements}}


ALL_PASS = {g: "pass" for g in ["security_cert", "pricing", "integration_docs", "uptime", "data_handling"]}
BANNED = ["verified", "safe", "secure", "guaranteed", "best on the market"]


def model_js(vendors, checklist="null"):
    return (f"(() => {{ const idx = {json.dumps(BUYER_INDEX)}; const reqs = D.buyerRequirements(idx, {checklist});"
            f" const m = D.resultsModel({json.dumps(vendors)}, reqs, idx.verdict_rule);"
            " return { kind: m.verdict.kind, names: (m.verdict.vendors.length ? m.verdict.vendors : (m.verdict.closest || [])).map((v) => v.name),"
            " ranks: m.vendors.map((v) => [v.name, v.rank, v.tied, v.eligible]), tiers: m.tiers,"
            " counts: m.vendors.map((v) => v.counts), summary: D.teamSummary(m),"
            " questions: m.vendors.map((v) => D.vendorQuestions(m, v).map((q) => q.text)),"
            " reqs: reqs.map((r) => [r.id, r.tier, r.kind]) }; })()")


class BuyerResults(unittest.TestCase):
    def assertPlain(self, summary):
        self.assertLessEqual(len(summary.split()), 60, summary)
        for word in BANNED:
            self.assertNotIn(word, summary.lower(), summary)
        self.assertIn("reviews the final decision", summary)

    def test_default_checklist_is_gates_then_seeded_preferred(self):
        out = run_js(model_js([vendor("A", ALL_PASS)]))
        self.assertEqual(out["reqs"], [
            ["data_handling", "must", "gate"], ["security_cert", "must", "gate"], ["pricing", "must", "gate"],
            ["integration_docs", "nice", "gate"], ["uptime", "nice", "gate"],
            ["trust_center", "nice", "buyer"], ["status_page", "nice", "buyer"]])
        self.assertEqual(out["tiers"], ["must", "nice"])  # no Industry-Specific item is on

    def test_added_items_and_industry_switches_join_their_tier(self):
        checklist = json.dumps({"items": [{"text": "Must store data in the US", "tier": "required"}, {"text": "  ", "tier": "preferred"}],
                                "industry": {"health_agreement": True}})
        out = run_js(model_js([vendor("A", ALL_PASS)], checklist))
        self.assertEqual([r for r in out["reqs"] if r[2] == "buyer"],
                         [["buyer_1", "must", "buyer"], ["health_agreement", "industry", "buyer"]])
        self.assertEqual(out["tiers"], ["must", "nice", "industry"])

    def test_an_added_row_set_to_industry_counts_as_preferred(self):
        checklist = json.dumps({"items": [{"text": "Old industry row", "tier": "industry"}], "industry": {}})
        out = run_js(model_js([vendor("A", ALL_PASS)], checklist))
        self.assertIn(["buyer_1", "nice", "buyer"], out["reqs"])
        self.assertEqual(out["tiers"], ["must", "nice"])

    def test_buyer_items_are_never_counted_as_met(self):
        out = run_js(model_js([vendor("A", ALL_PASS)]))
        self.assertEqual(out["counts"][0]["nice"], {"met": 2, "total": 4})

    def test_one_vendor_says_whether_it_meets_every_required_item(self):
        out = run_js(model_js([vendor("Asana", {**ALL_PASS, "data_handling": "partial"}, {"data_handling": ["regions"]})]))
        self.assertEqual(out["kind"], "single")
        self.assertIn("Asana meets 2 of our 3 required items but has not shown where it stores customer data.", out["summary"])
        self.assertPlain(out["summary"])

    def test_winner_is_eligible_and_named_with_the_runner_up_gap(self):
        out = run_js(model_js([vendor("B", {**ALL_PASS, "pricing": "fail"}), vendor("A", ALL_PASS)]))
        self.assertEqual((out["kind"], out["names"]), ("winner", ["A"]))
        self.assertEqual(out["ranks"], [["A", 1, False, True], ["B", 2, False, False]])
        self.assertTrue(out["summary"].startswith("A is the best fit for our requirements."))
        self.assertIn("while B has not shown", out["summary"])
        self.assertPlain(out["summary"])

    def test_eligible_vendors_rank_by_preferred_met(self):
        out = run_js(model_js([vendor("A", {**ALL_PASS, "uptime": "partial"}), vendor("B", ALL_PASS)]))
        self.assertEqual(out["names"], ["B"])

    def test_tie_names_both_and_says_what_separates_them(self):
        same = run_js(model_js([vendor("A", ALL_PASS), vendor("B", ALL_PASS)]))
        self.assertEqual((same["kind"], same["names"]), ("tie", ["A", "B"]))
        self.assertEqual(same["ranks"], [["A", 1, True, True], ["B", 1, True, True]])
        self.assertIn("nothing in the results separates them yet", same["summary"])
        diff = run_js(model_js([vendor("A", {**ALL_PASS, "uptime": "partial"}), vendor("B", {**ALL_PASS, "integration_docs": "fail"})]))
        self.assertEqual(diff["kind"], "tie")
        self.assertIn("only A has shown public guides for connecting it to our other tools", diff["summary"])
        for out in (same, diff):
            self.assertPlain(out["summary"])

    def test_no_eligible_vendor_names_the_closest(self):
        out = run_js(model_js([vendor("A", {**ALL_PASS, "pricing": "fail", "security_cert": "fail"}),
                               vendor("B", {**ALL_PASS, "data_handling": "partial"}, {"data_handling": ["regions"]})]))
        self.assertEqual((out["kind"], out["names"]), ("none", ["B"]))
        self.assertIn("No vendor meets every required item", out["summary"])
        self.assertIn("B comes closest, meeting 2 of 3, but has not shown where it stores customer data.", out["summary"])
        self.assertPlain(out["summary"])

    def test_summary_stays_under_60_words_with_long_names(self):
        long = "Example Enterprise Collaboration Platform International Holdings"
        out = run_js(model_js([vendor(long, ALL_PASS), vendor(long + " Two", {**ALL_PASS, "pricing": "fail"},
                                                                {"pricing": ["unit_price", "billing_terms"]})]))
        self.assertPlain(out["summary"])

    def test_questions_cover_each_gap_once_and_stay_neutral(self):
        out = run_js(model_js([vendor("A", {**ALL_PASS, "data_handling": "partial", "uptime": "fail"}, {"data_handling": ["regions"]})]))
        qs = out["questions"][0]
        self.assertEqual(len(qs), 4)  # data handling, uptime, and the two seeded items
        self.assertEqual(qs[0], "Your public pages explain how customers export their data and how and when customer data is deleted. "
                                "Could you also tell us where customer data is stored, and point us to where this is published?")
        self.assertTrue(all(q.count("?") == 1 for q in qs), qs)

    def test_a_vendor_with_no_gaps_has_no_questions(self):
        idx_no_seeds = json.dumps({"items": [], "industry": {}})
        out = run_js(model_js([vendor("A", ALL_PASS)], idx_no_seeds))
        self.assertEqual(out["questions"], [[]])

    def test_question_email_is_plain_text_with_placeholders(self):
        text = run_js('D.questionEmail("Asana", [{text: "Q one?"}, {text: "Q two?"}])')
        lines = text.split("\n")
        self.assertEqual(lines[0], "Subject: Questions from our review of Asana")
        self.assertIn("[Contact name]", lines[2])
        self.assertIn("1. Q one?", lines)
        self.assertIn("2. Q two?", lines)
        self.assertEqual(lines[-1], "[Your name]")
