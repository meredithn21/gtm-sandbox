"""Rulebook v0.4 (frozen) and the Phase 2 test files: the rulebook loads for both run sets, the new
statuses, the evaluation thresholds, the test case table and the failure log. No model calls.
"""

import csv
import hashlib
import subprocess
import unittest
from pathlib import Path

import yaml

from src.rulebook import RULEBOOKS, load, rules_for_vendor, select_rules, validate
from src.simulate import ROOT

DRAFT = RULEBOOKS / "regulated_v0.4.yaml"
FROZEN_SHA256 = "179a04e94673c6f3c37ad2137d0587d7dde4fa2e29e38522ae842a94af9284fc"
V03 = RULEBOOKS / "regulated_v0.3.yaml"
THRESHOLDS = ROOT / "config" / "evaluation_thresholds.yaml"
CASES = ROOT / "data" / "test_cases.csv"
FAILURES = ROOT / "docs" / "failure_log_phase2.csv"
MAX = 15

INTAKE = {"rules": [
    {"id": f"i{n}_intake", "code": f"I{n}", "tier": "required", "question": "q", "evidence": "e",
     "parts": [{"id": "p", "name": "p", "keywords": ["k"], "step": "s"}]} for n in (1, 2)]}


def rows():
    return list(csv.DictReader(CASES.read_text().splitlines()))


class DraftRulebook(unittest.TestCase):
    def setUp(self):
        self.book = load(DRAFT)

    def test_draft_is_valid_and_has_the_20_rule_library(self):
        self.assertEqual(validate(self.book), [])
        self.assertEqual([r["code"] for r in self.book["rules"]],
                         [f"C{n}" for n in range(1, 15)] + ["H1", "H2", "H3", "F1", "F2", "F3"])
        knockouts = {r["code"] for r in self.book["rules"] if r["tier"] == "knockout"}
        self.assertEqual(knockouts, {"C3", "H1", "F1"})
        self.assertFalse(any(r["code"].startswith("I") for r in self.book["rules"]))

    def test_both_run_sets_load_15_rules_with_and_without_intake(self):
        for vertical in ("fintech", "healthcare"):
            for intake in ({}, INTAKE):
                picked = select_rules(self.book, {"vertical": vertical}, intake, MAX)
                self.assertEqual(len(picked["rules"]), 15, (vertical, bool(intake)))
                self.assertEqual(len({r["id"] for r in picked["rules"]}), 15)

    def test_the_engine_loads_the_draft_by_path(self):
        info = rules_for_vendor("none", {"vertical": "fintech"}, {"max_rounds": MAX}, DRAFT)
        self.assertEqual(info["version"], "0.4")
        self.assertEqual(len(info["rules"]), 15)

    def test_fintech_leads(self):
        self.assertEqual(self.book["test_plan"]["lead_vertical"], "fintech")
        self.assertEqual(self.book["test_plan"]["vertical_order"], ["fintech", "healthcare"])
        self.assertEqual(list(self.book["run_sets"]), ["fintech", "healthcare"])

    def test_c3_has_no_duplicate_piece_and_one_piece_carries_the_12_month_condition(self):
        c3 = next(r for r in self.book["rules"] if r["code"] == "C3")
        self.assertEqual(len(c3["checklist"]), len(set(c3["checklist"])))
        self.assertEqual(sum("audit period or report date" in c for c in c3["checklist"]), 1)
        self.assertEqual(sum("12 months" in c for c in c3["checklist"]), 1)
        self.assertLessEqual(len(c3["parts"]), 3)

    def test_fix_steps_one_per_piece_at_most_three_and_none_for_preferred_in_the_report(self):
        for r in self.book["rules"]:
            self.assertLessEqual(len(r.get("parts") or []), 3, r["code"])
        for vertical in ("fintech", "healthcare"):
            for r in select_rules(self.book, {"vertical": vertical}, {}, MAX)["rules"]:
                if r["tier"] in ("knockout", "required"):
                    self.assertTrue(r.get("parts"), r["code"])
                else:
                    self.assertFalse(r["must_have"], r["code"])  # build_steps skips these

    def test_rule_text_matches_the_rulebook(self):
        rules = {r["code"]: r for r in self.book["rules"]}
        self.assertIn("what happens to data after the contract ends", rules["C4"]["checklist"][2])
        self.assertIn("what happens to their data after the contract ends", rules["C4"]["parts"][2]["step"])
        self.assertEqual(rules["F1"]["parts"][2]["step"], "State the date of your most recent PCI DSS validation.")
        self.assertNotIn("not_enough", rules["C10"])
        self.assertTrue(rules["C8"]["notes"] and rules["C6"]["notes"] and rules["F1"]["notes"] and rules["C4"]["notes"])

    def test_every_rule_lists_pages_from_the_collection_list(self):
        pages = set(self.book["collection_list"])
        for r in self.book["rules"]:
            self.assertTrue(r["pages"], r["code"])
            self.assertLessEqual(set(r["pages"]), pages, r["code"])

    def test_knockout_rules_name_their_knockout_piece(self):
        for r in self.book["rules"]:
            if r["tier"] == "knockout":
                self.assertIn(r["knockout_part"], [p["id"] for p in r["parts"]], r["code"])
            else:
                self.assertNotIn("knockout_part", r, r["code"])

    def test_the_draft_is_the_default_regulated_rulebook(self):
        from src.rulebook import METHODS, REGULATED
        self.assertEqual(REGULATED, DRAFT)
        # The Methods page explains v0.5, the rulebook the saved runs and the live test use (Dec 7 2026).
        self.assertEqual(METHODS, RULEBOOKS / "regulated_v0.5.yaml")

    def test_v04_is_frozen(self):
        # Frozen Nov 13 2026. A change needs a new version file, not an edit (rulebook Section 9.6).
        self.assertEqual(self.book["frozen"], "2026-11-13")
        self.assertEqual(hashlib.sha256(DRAFT.read_bytes()).hexdigest(), FROZEN_SHA256)

    def test_runs_saved_on_the_draft_name_read_the_renamed_file(self):
        from src.report import rulebook_path
        self.assertEqual(rulebook_path({"rulebook": {"path": "config/rulebooks/regulated_v0.4_draft.yaml"}}),
                         "config/rulebooks/regulated_v0.4.yaml")

    def test_v03_is_unchanged_from_main(self):
        on_main = subprocess.run(["git", "show", "origin/main:config/rulebooks/regulated_v0.3.yaml"],
                                 cwd=ROOT, capture_output=True)
        if on_main.returncode:
            self.skipTest("origin/main not available")
        self.assertEqual(hashlib.sha256(on_main.stdout).hexdigest(), hashlib.sha256(V03.read_bytes()).hexdigest())


class Statuses(unittest.TestCase):
    def setUp(self):
        self.statuses = load(DRAFT)["statuses"]

    def test_not_retrieved_is_separate_from_not_found_and_not_collected(self):
        for key in ("not_retrieved", "not_found", "not_collected"):
            self.assertIn(key, self.statuses)
        labels = [self.statuses[k]["label"] for k in ("not_retrieved", "not_found", "not_collected")]
        self.assertEqual(len(set(labels)), 3)
        self.assertEqual(self.statuses["not_retrieved"]["status"], "proposed")

    def test_not_found_uses_the_rulebook_wording(self):
        self.assertEqual(self.statuses["not_found"]["label"], "Not found in reviewed sources")

    def test_internal_gaps_never_produce_a_fix_step(self):
        self.assertFalse(self.statuses["not_retrieved"]["fix_step"])
        self.assertFalse(self.statuses["not_collected"]["fix_step"])
        self.assertTrue(self.statuses["not_found"]["fix_step"])

    def test_report_text_uses_the_rulebook_wording(self):
        app = (ROOT / "dashboard" / "app.js").read_text()
        self.assertIn("Not found in reviewed sources.", app)
        self.assertNotIn("not published on the vendor's pages", app)


class Thresholds(unittest.TestCase):
    def test_thresholds_are_ratified_with_the_agreed_values(self):
        t = yaml.safe_load(THRESHOLDS.read_text())
        self.assertEqual(t["status"], "ratified")
        self.assertEqual(str(t["ratified_on"]), "2026-11-15")
        th = t["thresholds"]
        self.assertEqual(th["agreement"]["min_percent"], 90)
        self.assertEqual(th["kappa"]["min"], 0.70)
        self.assertEqual((th["limit_below"]["percent"], th["limit_below"]["outcome"]), (80, "LIMIT"))
        self.assertEqual(th["false_met"]["max"], 0)
        self.assertEqual((th["consistency"]["runs"], th["consistency"]["min_percent_identical"]), (3, 80))
        self.assertEqual(th["keyword_baseline_b2"]["within_points"], 5)
        self.assertEqual(th["review_time"]["max_minutes_per_rule"], 15)


class TestCases(unittest.TestCase):
    def test_case_set_matches_rulebook_section_9_1(self):
        by_cat = {}
        for r in rows():
            by_cat.setdefault(r["Category"], []).append(r["ID"])
        self.assertEqual(len(by_cat["golden"]), 5)
        self.assertEqual(len(by_cat["normal"]), 5)
        self.assertEqual(by_cat["edge"], [f"E{n}" for n in range(1, 9)])
        self.assertEqual(by_cat["adversarial"], [f"X{n}" for n in range(1, 9)])
        self.assertNotIn("baseline_control", by_cat)  # the v0.1 vendors are archived

    def test_every_case_runs_on_the_draft_rulebook(self):
        for r in rows():
            self.assertEqual(r["Rulebook"], "regulated_v0.4", r["ID"])

    def test_no_archived_vendor_is_in_a_test_set(self):
        text = CASES.read_text().lower()
        for name in ("asana", "smartsheet", "teamwork", "workfront", "monday"):
            self.assertNotIn(name, text)

    def test_observed_and_baseline_are_left_to_fill(self):
        for r in rows():
            self.assertEqual((r["Observed result"], r["Baseline result"]), ("fill", "fill"), r["ID"])

    def test_x7_is_proposed_and_x8_is_decided_not_met(self):
        cases = {r["ID"]: r for r in rows()}
        self.assertEqual(cases["X7"]["Case status"], "proposed")
        self.assertIn("never Met", cases["X7"]["Expected result"])
        self.assertEqual(cases["X8"]["Case status"], "decided")
        self.assertTrue(cases["X8"]["Expected result"].startswith("C3 Not met"))
        self.assertIn("Disqualified", cases["X8"]["Expected result"])
        others = [r for r in rows() if r["ID"] != "X7"]
        self.assertFalse(any(r["Case status"] == "proposed" for r in others))


class FailureLog(unittest.TestCase):
    def test_first_entry_is_the_asana_retrieval_miss(self):
        first = next(csv.DictReader(FAILURES.read_text().splitlines()))
        self.assertEqual(first["entry"], "1")
        self.assertEqual(first["category"], "retrieval")
        self.assertIn("asana", first["run_id"])
        self.assertTrue((ROOT / "archive" / "2026-10-work-management" / "runs" / f"{first['run_id']}.json").exists())


if __name__ == "__main__":
    unittest.main()
