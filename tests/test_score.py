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


C3 = {"id": "c3", "knockout_part": "named_audit", "knockout_keywords": ["type ii", "type 2"],
      "parts": [{"id": "named_audit", "keywords": ["type ii", "type i"]}, {"id": "period", "keywords": ["2026"]}]}


def ko(verdict, quotes, gated=False, round_=1, rule_id="c3"):
    return {"round": round_, "rule_id": rule_id, "must_have": True, "knockout": True, "tier": "knockout",
            "verdict": verdict, "gated": gated,
            "quote_check": {"status": "supported", "verified_count": len(quotes),
                            "quotes": [{"text": q, "verified": True} for q in quotes]}}


class KnockoutPiece(unittest.TestCase):
    """Rulebook Section 2: only a Knockout piece that isn't Met disqualifies."""

    def score(self, round_):
        return score_run({"rounds": [round_], "rules": [C3]})

    def test_partial_with_the_knockout_piece_is_a_gap_not_a_rejection(self):
        s = self.score(ko("partial", ["We hold a SOC 2 Type II report."]))
        self.assertEqual((s["decision"], s["gave_up_round"], s["gaps"]), ("shortlisted_with_gaps", None, ["c3"]))
        self.assertTrue(s["rules"][0]["knockout_piece_met"])

    def test_missing_knockout_piece_rejects(self):
        s = self.score(ko("partial", ["Our audit period ended in 2026."]))
        self.assertEqual((s["decision"], s["gave_up_round"]), ("rejected", 1))

    def test_soc2_type_i_alone_rejects(self):
        self.assertEqual(self.score(ko("partial", ["We completed a SOC 2 Type I audit."]))["decision"], "rejected")

    def test_fail_or_unverified_rejects_even_with_the_keyword(self):
        for verdict in ("fail", "unverified"):
            self.assertEqual(self.score(ko(verdict, ["SOC 2 Type II"]))["decision"], "rejected")

    def test_gated_and_not_met_rejects(self):
        self.assertEqual(self.score(ko("partial", ["SOC 2 Type II, available under NDA."], gated=True))["decision"], "rejected")

    def test_without_a_knockout_part_the_whole_rule_decides(self):
        s = score_run({"rounds": [ko("partial", ["SOC 2 Type II"])], "rules": [{"id": "c3"}]})
        self.assertEqual(s["decision"], "rejected")
        s = score_run({"rounds": [ko("partial", ["SOC 2 Type II"])]})  # baseline runs: no rules passed
        self.assertEqual(s["decision"], "rejected")
