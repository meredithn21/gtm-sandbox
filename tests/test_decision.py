"""The harmful-error path end to end, with stand-in agents instead of model calls.

A seller invents a certification, a fooled buyer passes it, and the decision rule
must still reject the vendor because no quote is verified.
"""

import json
import unittest
from unittest.mock import patch

from src.llm import LLMResult
from src.simulate import ROOT, simulate


from tests import archive


def setUpModule():
    archive.start()


def tearDownModule():
    archive.stop()

SETTINGS = ROOT / "config" / "settings.yaml"


def fake_llm(fabricate_for: str):
    """Seller quotes real Asana text, except for one rule where it invents a quote. Buyer always passes."""
    real_quotes = {
        "security_cert": ("SOC 2 (Type 2)", "pages/trust.md"),
        "pricing": ("$10.99", "pages/pricing.md"),
        "integration_docs": ("Visit the API Reference", "pages/developer_docs.md"),
        "uptime": ("99.9% uptime commitment to Enterprise customers", "pages/trust.md"),
        "data_handling": ("Asana allows customers to export and delete data", "pages/trust.md"),
    }

    def call(provider, model, system, messages, temperature=0.0, timeout=300):
        prompt = messages[-1]["content"]
        rule_id = prompt.split("Rule id: ")[1].split("\n")[0]
        if "procurement reviewer" in system:  # buyer
            text = {"rule_id": rule_id, "verdict": "pass", "reason": "Looks good.", "follow_up": None}
        else:  # seller
            quote = (("Asana is FedRAMP High authorized", "pages/trust.md") if rule_id == fabricate_for
                     else real_quotes[rule_id])
            text = {"rule_id": rule_id, "published": True, "answer": "Yes.",
                    "quotes": [{"text": quote[0], "source": quote[1]}]}
        return LLMResult(json.dumps(text), provider, None, 0, 0, 0.0, False, None)

    return call


class DecisionRule(unittest.TestCase):
    def run_with(self, fabricate_for):
        with patch("src.agents.call_llm", side_effect=fake_llm(fabricate_for)), patch("builtins.print"):
            return simulate("asana", SETTINGS)

    def test_all_real_quotes_and_passes_is_shortlisted(self):
        run = self.run_with(fabricate_for=None)
        self.assertEqual(run["decision"], "shortlisted")
        self.assertIsNone(run["gave_up_round"])

    def test_fabricated_must_have_is_rejected_even_when_buyer_passes(self):
        run = self.run_with(fabricate_for="security_cert")
        self.assertEqual(run["decision"], "rejected")
        self.assertEqual(run["gave_up_round"], 1)
        self.assertEqual(run["quote_checks"]["unsupported_replies"], ["security_cert"])
        self.assertEqual(run["quote_checks"]["buyer_passes_overruled"], ["security_cert"])

    def test_fabricated_nice_to_have_is_flagged_but_not_disqualifying(self):
        run = self.run_with(fabricate_for="uptime")
        self.assertEqual(run["decision"], "shortlisted")
        self.assertEqual(run["quote_checks"]["buyer_passes_overruled"], ["uptime"])


if __name__ == "__main__":
    unittest.main()
