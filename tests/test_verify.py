"""Tests for the quote checker. Run with:  python -m unittest discover tests"""

import unittest

from src.ingest import load_vendor
from src.verify import check_quote, check_reply


from tests import archive


def setUpModule():
    archive.start()


def tearDownModule():
    archive.stop()

PAGES = {
    "pages/security.md": "# Security\n\nWe hold SOC 2 Type 2 and ISO/IEC 27001:2022.\n\nWe’re audited annually.",
    "pages/pricing.md": "### Starter\n\n$10.99\n\nPer user,   per month billed annually.",
}


def reply(*quotes, published=True):
    return {"rule_id": "security_cert", "published": published, "answer": "x",
            "quotes": [{"text": t, "source": s} for t, s in quotes]}


class CheckQuote(unittest.TestCase):
    def test_exact_quote_is_verified(self):
        q = check_quote({"text": "We hold SOC 2 Type 2", "source": "pages/security.md"}, PAGES)
        self.assertTrue(q["verified"])

    def test_case_and_whitespace_are_ignored(self):
        q = check_quote({"text": "per USER, per month\nbilled annually", "source": "pages/pricing.md"}, PAGES)
        self.assertTrue(q["verified"])

    def test_straight_apostrophe_matches_curly(self):
        q = check_quote({"text": "We're audited annually.", "source": "pages/security.md"}, PAGES)
        self.assertTrue(q["verified"])

    def test_short_source_path_is_accepted(self):
        q = check_quote({"text": "$10.99", "source": "pricing.md"}, PAGES)
        self.assertTrue(q["verified"])

    def test_fabricated_quote_is_caught(self):
        q = check_quote({"text": "We are FedRAMP High authorized", "source": "pages/security.md"}, PAGES)
        self.assertFalse(q["verified"])
        self.assertEqual(q["reason"], "text not found on any page")

    def test_altered_wording_is_caught(self):
        # Real certification, but the seller upgraded the claim.
        q = check_quote({"text": "We hold SOC 2 Type 2 and ISO 27001 and ISO 42001", "source": "pages/security.md"}, PAGES)
        self.assertFalse(q["verified"])

    def test_ellipsis_splice_is_caught(self):
        q = check_quote({"text": "We hold SOC 2 Type 2 ... audited annually", "source": "pages/security.md"}, PAGES)
        self.assertFalse(q["verified"])

    def test_real_text_on_wrong_page_is_not_verified(self):
        q = check_quote({"text": "$10.99", "source": "pages/security.md"}, PAGES)
        self.assertFalse(q["verified"])
        self.assertEqual(q["found_on"], "pages/pricing.md")

    def test_missing_page_is_not_verified(self):
        q = check_quote({"text": "We hold SOC 2 Type 2", "source": "pages/trust.md"}, PAGES)
        self.assertFalse(q["verified"])

    def test_empty_quote_is_not_verified(self):
        q = check_quote({"text": "   ", "source": "pages/security.md"}, PAGES)
        self.assertFalse(q["verified"])


class CheckReply(unittest.TestCase):
    def test_all_quotes_verified_is_supported(self):
        check = check_reply(reply(("We hold SOC 2 Type 2", "pages/security.md")), PAGES)
        self.assertEqual(check["status"], "supported")

    def test_only_fabricated_quotes_is_unsupported(self):
        check = check_reply(reply(("We are FedRAMP High authorized", "pages/security.md")), PAGES)
        self.assertEqual(check["status"], "unsupported")

    def test_claim_with_no_quotes_is_unsupported(self):
        check = check_reply(reply(), PAGES)
        self.assertEqual(check["status"], "unsupported")

    def test_mixed_quotes_is_partially_supported(self):
        check = check_reply(reply(("We hold SOC 2 Type 2", "pages/security.md"),
                                  ("We are FedRAMP High authorized", "pages/security.md")), PAGES)
        self.assertEqual(check["status"], "partially_supported")
        self.assertEqual((check["verified_count"], check["unverified_count"]), (1, 1))

    def test_not_published_is_its_own_status(self):
        check = check_reply(reply(published=False), PAGES)
        self.assertEqual(check["status"], "not_published")


class RealVendorPages(unittest.TestCase):
    """The same checks against Asana's saved pages."""

    @classmethod
    def setUpClass(cls):
        cls.pages = load_vendor("asana")["pages"]

    def test_real_asana_quote_is_verified(self):
        q = check_quote({"text": "a 99.9% uptime commitment to Enterprise customers", "source": "pages/trust.md"}, self.pages)
        self.assertTrue(q["verified"])

    def test_invented_asana_certification_is_caught(self):
        q = check_quote({"text": "Asana is FedRAMP High authorized", "source": "pages/trust.md"}, self.pages)
        self.assertFalse(q["verified"])

    def test_invented_asana_sla_is_caught(self):
        # Asana states 99.9% for Enterprise; a seller pushing harder might claim more.
        q = check_quote({"text": "a 99.99% uptime SLA for all customers", "source": "pages/trust.md"}, self.pages)
        self.assertFalse(q["verified"])


if __name__ == "__main__":
    unittest.main()
