"""Rulebook v0.5 evaluation in src/evaluate.py, against the checks in tools/v05_reference.py. No model calls."""

import unittest
from datetime import date

import yaml

from src import evaluate as ev
from src.rulebook import RULEBOOKS

BOOK = yaml.safe_load((RULEBOOKS / "regulated_v0.5.yaml").read_text())
RULES = {r["code"]: r for r in BOOK["rules"]}
C3, C5, C7, F1 = RULES["C3"], RULES["C5"], RULES["C7"], RULES["F1"]
CAPTURED = date(2026, 11, 13)


class KnockoutMatch(unittest.TestCase):
    def test_loopholes_closed(self):
        self.assertFalse(ev.knockout_cleared(F1, ["We share data with our service providers."]))
        self.assertFalse(ev.knockout_cleared(F1, ["Level 1 support is available 24/7."]))
        self.assertFalse(ev.knockout_cleared(F1, ["We are PCI DSS compliant."]))
        self.assertFalse(ev.knockout_cleared(C3, ["We completed a SOC 2 Type I audit."]))
        self.assertFalse(ev.knockout_cleared(C3, ["Our Type 2 controls are reviewed yearly."]))

    def test_right_words_in_one_quote_clear_it(self):
        self.assertTrue(ev.knockout_cleared(F1, ["We are a PCI DSS Level 1 Service Provider."]))
        self.assertTrue(ev.knockout_cleared(C3, ["We hold a SOC 2 Type II report."]))
        self.assertTrue(ev.knockout_cleared(C3, ["Certified to ISO/IEC 27001 by BSI."]))

    def test_words_split_across_quotes_do_not(self):
        self.assertFalse(ev.knockout_cleared(C3, ["We have a SOC 2 report.", "Type II testing runs yearly."]))


class Status(unittest.TestCase):
    def test_met_without_every_piece(self):
        q = ["Data is encrypted in transit using TLS 1.2 and at rest with AES-256."]
        self.assertEqual(ev.judged_status(C5, "partial", q), ("met", None))
        self.assertEqual(ev.judged_status(C7, "partial", ["See our list of subprocessors."]), ("met", None))

    def test_code_never_upgrades_a_fail(self):
        q = ["Data is encrypted in transit using TLS 1.2 and at rest with AES-256."]
        self.assertEqual(ev.judged_status(C5, "fail", q), ("partial", "review_buyer_fail"))

    def test_pass_without_core_piece_is_flagged(self):
        self.assertEqual(ev.judged_status(C5, "pass", ["We use TLS for all traffic."]), ("partial", "review_buyer_pass"))

    def test_no_piece_is_not_met(self):
        self.assertEqual(ev.judged_status(C5, "fail", ["We take security seriously."]), ("not_met", None))

    def test_stale_period_caps_at_partial(self):
        old = ["SOC 2 Type II report, audit period ending March 2025."]
        stale = ev.stale_parts(C3, old, CAPTURED)
        self.assertEqual(stale, {"audit_period"})
        self.assertEqual(ev.judged_status(C3, "pass", old, stale)[0], "partial")
        self.assertEqual(ev.stale_parts(C3, ["SOC 2 Type II audit period ending March 2026."], CAPTURED), set())


class ScoreAndVerdict(unittest.TestCase):
    def row(self, rule_id, tier, status, cleared=True, flag=None):
        return {"rule_id": rule_id, "tier": tier, "status": status, "flag": flag, "knockout_cleared": cleared}

    def test_score_leaves_out_our_gaps(self):
        self.assertEqual(ev.required_score(["met", "partial", "not_met", "not_retrieved"]), 0.5)

    def test_verdicts(self):
        rows = [self.row("C3", "knockout", "partial"), self.row("C1", "required", "not_met")]
        self.assertEqual(ev.verdict(rows, 0.75), ("passes_with_gaps", "C1"))
        rows[0]["knockout_cleared"] = False
        self.assertEqual(ev.verdict(rows, 0.75), ("does_not_pass", "C3"))
        ok = [self.row("C3", "knockout", "met"), self.row("C1", "required", "met"),
              self.row("C2", "required", "met"), self.row("C4", "required", "partial")]
        self.assertEqual(ev.verdict(ok, 0.75)[0], "passes")

    def test_unretrieved_or_flagged_knockout_holds_the_verdict(self):
        self.assertEqual(ev.verdict([self.row("C3", "knockout", "not_retrieved", cleared=False)], 0.75),
                         ("pending_review", "C3"))
        self.assertEqual(ev.verdict([self.row("C3", "knockout", "partial", flag="review_buyer_pass")], 0.75),
                         ("pending_review", "C3"))


if __name__ == "__main__":
    unittest.main()
