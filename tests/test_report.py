"""Tests for the recommended fixes. Run with:  python -m unittest discover tests"""

import unittest

from src.report import DRAFT, build_fixes, fix_kind

RULES = [
    {"id": "security_cert", "evidence": "A named certification with a report or trust-center page"},
    {"id": "pricing", "evidence": "Prices or a clear pricing formula"},
    {"id": "uptime", "evidence": "A stated uptime percentage"},
]


def rnd(number, rule_id, verdict, status="supported", verified=1, must_have=True, reason="Model text."):
    return {"round": number, "rule_id": rule_id, "must_have": must_have, "verdict": verdict,
            "quote_check": None if verdict is None else {"status": status, "verified_count": verified},
            "buyer": {"reply": {"reason": reason}}}


class FixKind(unittest.TestCase):
    def test_met_rule_needs_no_fix(self):
        self.assertIsNone(fix_kind(rnd(1, "pricing", "pass")))

    def test_not_published_is_missing(self):
        self.assertEqual(fix_kind(rnd(1, "pricing", "fail", status="not_published", verified=0)), "missing")

    def test_partial_is_incomplete(self):
        self.assertEqual(fix_kind(rnd(1, "pricing", "partial")), "incomplete")

    def test_unverified_is_unverifiable(self):
        self.assertEqual(fix_kind(rnd(1, "pricing", "unverified", status="unsupported", verified=0)), "unverifiable")

    def test_pass_overruled_by_quote_check_is_unverifiable(self):
        self.assertEqual(fix_kind(rnd(1, "pricing", "pass", status="unsupported", verified=0)), "unverifiable")

    def test_agent_error_gets_no_fix(self):
        self.assertIsNone(fix_kind(rnd(1, "pricing", None)))


class BuildFixes(unittest.TestCase):
    def setUp(self):
        self.run = {"rules": RULES, "rounds": [
            rnd(1, "security_cert", "pass"),
            rnd(2, "pricing", "fail", status="not_published", verified=0, reason="They hid prices."),
            rnd(3, "uptime", "partial", must_have=False),
        ]}

    def test_one_fix_per_unmet_rule_including_nice_to_haves(self):
        fixes = build_fixes(self.run)
        self.assertEqual([f["rule_id"] for f in fixes], ["pricing", "uptime"])
        self.assertFalse(fixes[1]["must_have"])

    def test_fix_text_comes_from_the_template_and_evidence_only(self):
        fix = build_fixes(self.run)[0]
        self.assertEqual(fix["fix"], "Publish prices or a clear pricing formula on a public page, "
                                     "as plain text an AI agent can read and quote.")
        self.assertNotIn("hid", fix["fix"])           # model text never enters the fix
        self.assertEqual(fix["buyer_reason"], "They hid prices.")  # shown separately as context

    def test_every_fix_starts_as_a_draft(self):
        self.assertTrue(all(f["review_status"] == DRAFT for f in build_fixes(self.run)))


if __name__ == "__main__":
    unittest.main()
