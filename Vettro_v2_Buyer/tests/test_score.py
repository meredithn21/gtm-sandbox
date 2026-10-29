"""Tests for scoring. Run with:  python -m unittest discover tests"""

import unittest

from src.score import rule_met, score_run


def rnd(number, rule_id, must_have, verdict, verified=1, status="supported"):
    check = None if verdict is None else {"status": status, "verified_count": verified, "quotes": []}
    return {"round": number, "rule_id": rule_id, "must_have": must_have,
            "verdict": verdict, "quote_check": check}


class RuleMet(unittest.TestCase):
    def test_pass_with_verified_quote_is_met(self):
        self.assertTrue(rule_met(rnd(1, "a", True, "pass")))

    def test_pass_without_verified_quote_is_not_met(self):
        self.assertFalse(rule_met(rnd(1, "a", True, "pass", verified=0, status="unsupported")))

    def test_partial_is_not_met(self):
        self.assertFalse(rule_met(rnd(1, "a", True, "partial")))

    def test_missing_verdict_is_not_met(self):
        self.assertFalse(rule_met(rnd(1, "a", True, None)))


class ScoreRun(unittest.TestCase):
    def test_coverage_counts_must_haves_separately(self):
        s = score_run({"rounds": [
            rnd(1, "security", True, "pass"),
            rnd(2, "pricing", True, "pass"),
            rnd(3, "docs", False, "pass"),
            rnd(4, "uptime", False, "partial"),
            rnd(5, "data", True, "partial"),
        ]})
        self.assertEqual(s["rule_coverage"], {"met": 3, "total": 5, "share": 0.6})
        self.assertEqual(s["must_have_coverage"], {"met": 2, "total": 3, "share": 0.667})
        self.assertEqual(s["nice_to_have_coverage"], {"met": 1, "total": 2, "share": 0.5})
        self.assertEqual(s["gave_up_round"], 5)
        self.assertEqual(s["decision"], "rejected")

    def test_gave_up_round_is_the_first_unmet_must_have(self):
        s = score_run({"rounds": [
            rnd(1, "security", True, "pass"),
            rnd(2, "docs", False, "fail"),       # nice-to-have: doesn't end the evaluation
            rnd(3, "pricing", True, "unverified"),
            rnd(4, "data", True, "fail"),
        ]})
        self.assertEqual(s["gave_up_round"], 3)

    def test_every_must_have_met_is_shortlisted(self):
        s = score_run({"rounds": [rnd(1, "security", True, "pass"), rnd(2, "docs", False, "fail")]})
        self.assertIsNone(s["gave_up_round"])
        self.assertEqual(s["decision"], "shortlisted")

    def test_incomplete_run_is_never_shortlisted(self):
        s = score_run({"rounds": [rnd(1, "security", True, "pass"), rnd(2, "docs", False, None)]})
        self.assertFalse(s["complete"])
        self.assertEqual(s["decision"], "rejected")
        self.assertEqual(s["verdict_counts"]["no_verdict"], 1)

    def test_no_nice_to_haves_gives_no_share_instead_of_dividing_by_zero(self):
        s = score_run({"rounds": [rnd(1, "security", True, "pass")]})
        self.assertEqual(s["nice_to_have_coverage"], {"met": 0, "total": 0, "share": None})

    def test_review_items_count_replies_with_unverified_quotes(self):
        s = score_run({"rounds": [
            rnd(1, "security", True, "pass", status="supported"),
            rnd(2, "pricing", True, "pass", verified=0, status="unsupported"),
            rnd(3, "docs", False, "partial", status="partially_supported"),
            rnd(4, "data", True, "fail", verified=0, status="not_published"),
        ]})
        self.assertEqual(s["review_items"], 2)

    def test_density_slot_is_empty_until_defined(self):
        s = score_run({"rounds": [rnd(1, "security", True, "pass")]})
        self.assertFalse(s["density"]["defined"])
        self.assertIsNone(s["density"]["value"])


if __name__ == "__main__":
    unittest.main()
