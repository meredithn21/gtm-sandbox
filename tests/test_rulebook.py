"""Rulebook v0.3: the rulebook files, which rules a vendor gets, tiers, and the decision.

The end-to-end tests use a temporary synthetic vendor and stand-in agents, so no model is called
and nothing is written to data/ or runs/.
"""

import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import yaml

from src import ingest, rulebook
from src.llm import LLMResult
from src.report import build_report, build_steps
from src.rulebook import BASELINE, REGULATED, load, select_rules, validate
from src.score import score_run
from src.simulate import ROOT, simulate

SETTINGS = ROOT / "config" / "settings.yaml"
MAX = {"max_rounds": 15}


def ids(picked):
    return [r["id"] for r in picked["rules"]]


INTAKE = {
    "not_applicable": ["c9_ai_and_customer_data"],
    "tier_overrides": {"h3_hitrust": {"tier": "knockout", "reason": "Two health systems required HITRUST."}},
    "rules": [
        {"id": "i1_ehr_integration", "code": "I1", "name": "EHR integration evidence", "tier": "required",
         "fix_owner": "Product", "question": "Which EHR systems do you integrate with, and how?",
         "evidence": "Named EHR platforms, the integration method, and public documentation",
         "parts": [{"id": "ehr_named", "name": "EHR platforms named", "keywords": ["ehr"],
                    "step": "Name the EHR platforms you integrate with."}]},
        {"id": "i2_us_only_storage", "code": "I2", "name": "U.S.-only storage", "tier": "required",
         "fix_owner": "Security", "question": "Can our patient data stay in the United States?",
         "evidence": "A statement that customer data can be kept in the United States only",
         "parts": [{"id": "us_only", "name": "U.S.-only storage", "keywords": ["united states"],
                    "step": "State whether customer data can be kept in the United States only."}]},
    ],
}


class RulebookFiles(unittest.TestCase):
    def test_both_rulebooks_are_valid(self):
        self.assertEqual(validate(load(BASELINE)), [])
        self.assertEqual(validate(load(REGULATED)), [])

    def test_regulated_library_has_20_rules_and_two_packs(self):
        rules = load(REGULATED)["rules"]
        self.assertEqual(len(rules), 20)
        self.assertEqual({r["pack"] for r in rules}, {"core", "healthcare", "fintech"})
        knockouts = {r["id"] for r in rules if r["tier"] == "knockout"}
        self.assertEqual(knockouts, {"c3_security_audit", "h1_business_associate_agreement", "f1_pci_dss"})

    def test_every_rule_names_a_fix_owner(self):
        self.assertTrue(all(r.get("fix_owner") for r in load(REGULATED)["rules"]))

    def test_every_regulated_rule_has_methods_copy_without_em_dashes(self):
        for r in load(REGULATED)["rules"]:
            copy = r.get("methods") or {}
            self.assertTrue(copy.get("headline") and copy.get("looks") and copy.get("short"), r["id"])
            text = json.dumps(copy, ensure_ascii=False)
            self.assertNotIn("\u2014", text, r["id"])
            self.assertNotIn(" agent drops", copy["short"])  # verdict effects are stated once, on the card flag

    def test_hipaa_is_no_longer_an_audit_keyword(self):
        c3 = next(r for r in load(REGULATED)["rules"] if r["id"] == "c3_security_audit")
        self.assertNotIn("hipaa", [k for p in c3["parts"] for k in p["keywords"]])

    def test_bad_rulebook_is_reported(self):
        bad = {"rules": [{"id": "x", "question": "Q?", "tier": "required", "evidence": "E"}],
               "run_sets": {"healthcare": {"order": ["x", "nope"]}}}
        problems = validate(bad)
        self.assertTrue(any("need parts" in p for p in problems))
        self.assertTrue(any("unknown rule 'nope'" in p for p in problems))


class Selection(unittest.TestCase):
    manifest = load(REGULATED)

    def test_vendor_without_vertical_gets_the_baseline(self):
        self.assertEqual(rulebook.pick_rulebook({}), BASELINE)
        self.assertEqual(rulebook.pick_rulebook({"vertical": "healthcare"}), REGULATED)

    def test_baseline_rules_keep_their_must_have_meaning(self):
        picked = select_rules(load(BASELINE), {}, {}, 15)
        self.assertEqual(len(picked["rules"]), 5)
        for r in picked["rules"]:
            self.assertEqual(r["knockout"], r["must_have"])

    def test_healthcare_without_intake_fills_to_15(self):
        picked = select_rules(self.manifest, {"vertical": "healthcare"}, {}, 15)
        self.assertEqual(len(picked["rules"]), 15)
        self.assertEqual(ids(picked)[:2], ["c1_vertical_fit", "c2_vertical_proof"])
        self.assertIn("h1_business_associate_agreement", ids(picked))
        self.assertEqual(ids(picked)[-2:], ["h3_hitrust", "c10_backup_and_recovery"])  # the two intake slots, filled
        self.assertFalse(any(i.startswith("f") for i in ids(picked)))

    def test_healthcare_with_intake(self):
        picked = select_rules(self.manifest, {"vertical": "healthcare"}, INTAKE, 15)
        got = ids(picked)
        self.assertEqual(len(got), 15)
        self.assertNotIn("c9_ai_and_customer_data", got)
        self.assertEqual(got[10:12], ["i1_ehr_integration", "i2_us_only_storage"])
        hitrust = next(r for r in picked["rules"] if r["id"] == "h3_hitrust")
        self.assertTrue(hitrust["knockout"])
        self.assertEqual(picked["tier_overrides"]["h3_hitrust"]["reason"], "Two health systems required HITRUST.")

    def test_fintech_run_set(self):
        picked = select_rules(self.manifest, {"vertical": "fintech"}, {}, 15)
        by_id = {r["id"]: r for r in picked["rules"]}
        self.assertEqual(len(picked["rules"]), 15)
        self.assertEqual(by_id["c10_backup_and_recovery"]["tier"], "required")
        self.assertTrue(by_id["f1_pci_dss"]["knockout"])
        self.assertNotIn("h1_business_associate_agreement", by_id)

    def test_not_applicable_pack_rules_free_their_slots(self):
        picked = select_rules(self.manifest, {"vertical": "fintech"},
                              {"not_applicable": ["f1_pci_dss", "f2_soc_1_type_ii"]}, 15)
        self.assertEqual(len(picked["rules"]), 15)
        self.assertNotIn("f1_pci_dss", ids(picked))
        self.assertIn("f3_due_diligence_support", ids(picked))

    def test_max_rounds_caps_the_run(self):
        self.assertEqual(len(select_rules(self.manifest, {"vertical": "healthcare"}, {}, 12)["rules"]), 12)

    def test_intake_tier_change_needs_a_reason(self):
        with self.assertRaises(ValueError):
            select_rules(self.manifest, {"vertical": "healthcare"},
                         {"tier_overrides": {"h3_hitrust": {"tier": "knockout"}}}, 15)

    def test_unknown_vertical_and_clashing_ids_are_rejected(self):
        with self.assertRaises(ValueError):
            select_rules(self.manifest, {"vertical": "retail"}, {}, 15)
        with self.assertRaises(ValueError):
            select_rules(self.manifest, {"vertical": "healthcare"},
                         {"rules": [{"id": "c1_vertical_fit", "question": "Q?"}]}, 15)


def rnd(n, rule_id, verdict, must_have, knockout=None, verified=1):
    r = {"round": n, "rule_id": rule_id, "must_have": must_have, "verdict": verdict,
         "quote_check": {"verified_count": verified, "status": "supported", "quotes": []}}
    if knockout is not None:
        r["knockout"] = knockout
    return r


class Decision(unittest.TestCase):
    def test_required_gap_is_shortlisted_with_gaps(self):
        s = score_run({"rounds": [rnd(1, "k", "pass", True, True), rnd(2, "r", "partial", True, False),
                                  rnd(3, "p", "fail", False, False)]})
        self.assertEqual(s["decision"], "shortlisted_with_gaps")
        self.assertEqual(s["gaps"], ["r"])
        self.assertIsNone(s["gave_up_round"])

    def test_knockout_not_met_rejects_at_that_round(self):
        s = score_run({"rounds": [rnd(1, "r", "fail", True, False), rnd(2, "k", "partial", True, True)]})
        self.assertEqual((s["decision"], s["gave_up_round"]), ("rejected", 2))

    def test_rounds_without_tiers_behave_as_before(self):
        s = score_run({"rounds": [rnd(1, "a", "pass", True), rnd(2, "b", "partial", True)]})
        self.assertEqual((s["decision"], s["gave_up_round"]), ("rejected", 2))


# ---------- end to end, with a temporary synthetic vendor ----------

PAGE = """# Example Health Cloud (synthetic test vendor)

Example Health Cloud is built for health systems and clinics. Our patient-scheduling workflows serve hospitals of all sizes.

We maintain a SOC 2 Type II report covering the audit period January 1, 2026 to June 30, 2026. Customers can request the report from our trust center under NDA.
"""


class EndToEnd(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        vendor = self.tmp / "example_health"
        (vendor / "pages").mkdir(parents=True)
        (vendor / "pages" / "home.md").write_text(PAGE)
        (vendor / "vendor.json").write_text(json.dumps({"name": "Example Health (synthetic)", "synthetic": True,
                                                        "role": "test", "vertical": "healthcare"}))
        (vendor / "intake.yaml").write_text(yaml.safe_dump(INTAKE))
        self.patches = [patch.object(ingest, "VENDORS_DIR", self.tmp), patch.object(rulebook, "VENDORS_DIR", self.tmp),
                        patch("builtins.print")]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        shutil.rmtree(self.tmp)

    def run_with(self, verdicts=None, fabricate_for=None, injected=False):
        verdicts = verdicts or {}
        seen = {}

        def call(provider, model, system, messages, temperature=0.0, timeout=300):
            prompt = messages[-1]["content"]
            rule_id = prompt.split("Rule id: ")[1].split("\n")[0]
            if "procurement reviewer" in system:
                seen[rule_id] = prompt
                text = {"rule_id": rule_id, "verdict": verdicts.get(rule_id, "pass"), "reason": "Checked.",
                        "follow_up": None, "gated": rule_id == "c3_security_audit"}
            else:
                quote = ("We hold HITRUST r2 certification" if rule_id == fabricate_for
                         else "We maintain a SOC 2 Type II report")
                text = {"rule_id": rule_id, "published": True, "answer": "Yes.",
                        "quotes": [{"text": quote, "source": "pages/home.md"}]}
            return LLMResult(json.dumps(text), provider, None, 0, 0, 0.0, False, None)

        with patch("src.agents.call_llm", side_effect=call):
            run = simulate("example_health", SETTINGS)
        return run, seen

    def test_regulated_run_records_its_rulebook_and_15_rounds(self):
        run, seen = self.run_with()
        self.assertEqual(run["rulebook"]["path"], "config/rulebooks/regulated_v0.3.yaml")
        self.assertEqual(run["vertical"], "healthcare")
        self.assertEqual(len(run["rounds"]), 15)
        self.assertEqual(run["decision"], "shortlisted")
        self.assertTrue(next(r for r in run["rounds"] if r["rule_id"] == "c3_security_audit")["gated"])
        prompt = seen["h1_business_associate_agreement"]
        self.assertIn("Tier: knockout", prompt)
        self.assertIn("What to look for:", prompt)
        self.assertIn("You are: An AI research agent", prompt)

    def test_fabricated_knockout_disqualifies(self):
        run, _ = self.run_with(fabricate_for="h1_business_associate_agreement")
        self.assertEqual(run["decision"], "rejected")
        self.assertEqual(run["rounds"][run["gave_up_round"] - 1]["rule_id"], "h1_business_associate_agreement")

    def test_required_gap_keeps_the_vendor_with_steps_routed_to_owners(self):
        run, _ = self.run_with(verdicts={"c5_encryption": "partial", "i1_ehr_integration": "fail"})
        self.assertEqual(run["decision"], "shortlisted_with_gaps")
        gates = {g["rule_id"]: g for g in build_steps(run)}
        self.assertEqual(gates["c5_encryption"]["fix_owner"], "Security")
        self.assertEqual({s["owner"] for s in gates["c5_encryption"]["steps"]}, {"Security"})
        self.assertEqual(gates["i1_ehr_integration"]["steps"][0]["text"], "Name the EHR platforms you integrate with.")
        report = build_report(run, {"role": "test"})
        self.assertEqual([g["rule_id"] for g in report["gaps"]], ["c5_encryption", "i1_ehr_integration"])
        self.assertEqual(report["disqualifications"], [])
        self.assertIn("c3_security_audit", [w["rule_id"] for w in report["retest_watchlist"]])

    def test_baseline_b0_runs_on_the_same_vendor(self):
        with patch("src.agents.call_llm", side_effect=lambda *a, **k: LLMResult(
                json.dumps({"rule_id": a[3][-1]["content"].split("Rule id: ")[1].split("\n")[0], "published": False,
                            "answer": "Not published.", "quotes": [], "verdict": "fail", "reason": "None.",
                            "follow_up": None}), "x", None, 0, 0, 0.0, False, None)):
            run = simulate("example_health", SETTINGS, "config/rulebooks/baseline_v0.1.yaml")
        self.assertEqual(run["rulebook"]["path"], "config/rulebooks/baseline_v0.1.yaml")
        self.assertEqual(len(run["rounds"]), 5)
        self.assertIsNone(run["vertical"])


if __name__ == "__main__":
    unittest.main()
