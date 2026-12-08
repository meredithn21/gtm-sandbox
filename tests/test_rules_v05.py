"""Rulebook v0.5 (draft, Dec 6 2026): config checks only. The engine still runs v0.4.

See CHANGES_v0.5.md. These tests check that v0.5 keeps every v0.4 rule field it did not mean to
change, that each rule's met_standard is consistent with its parts, and that the reference logic in
tools/v05_reference.py behaves as the change log says.
"""
import unittest
from pathlib import Path

import yaml

from src import rulebook
from tools import v05_reference as ref

ROOT = Path(__file__).resolve().parents[1]
V04 = ROOT / "config" / "rulebooks" / "regulated_v0.4.yaml"
V05 = ROOT / "config" / "rulebooks" / "regulated_v0.5.yaml"


class RulebookV05(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.old = yaml.safe_load(V04.read_text())
        cls.new = yaml.safe_load(V05.read_text())

    def test_version_and_draft(self):
        self.assertEqual(self.new["version"], "0.5")
        self.assertIsNone(self.new["frozen"])
        self.assertEqual(self.new["previous_version"], "0.4")

    def test_engine_default_is_still_v04(self):
        self.assertEqual(rulebook.REGULATED.name, "regulated_v0.4.yaml")

    def test_same_rules_and_run_sets(self):
        self.assertEqual([r["id"] for r in self.old["rules"]], [r["id"] for r in self.new["rules"]])
        for key in ("run_sets", "collection_list", "context_only", "test_plan", "buyer_profile", "max_rules_per_run"):
            self.assertEqual(self.old[key], self.new[key], key)

    def test_only_intended_rule_fields_changed(self):
        allowed = {"knockout_keywords", "methods"}  # methods: Methods-page copy, not rule logic
        for a, b in zip(self.old["rules"], self.new["rules"]):
            for key in a:
                if key in allowed or (a["id"] == "c3_security_audit" and key == "not_enough"):
                    continue
                self.assertEqual(a[key], b.get(key), f"{a['id']}.{key}")

    def test_met_standard_matches_parts(self):
        for r in self.new["rules"]:
            ms = r["met_standard"]
            parts = [p["id"] for p in r.get("parts", [])]
            if "basis" in ms:
                self.assertEqual(ms["basis"], "buyer_rating")
                self.assertFalse(parts, r["id"])
                continue
            self.assertTrue(set(ms["core"]) <= set(parts), r["id"])
            self.assertTrue(len(ms["core"]) <= ms["min_pieces"] <= len(parts), r["id"])

    def test_knockouts_have_a_match_test(self):
        for r in self.new["rules"]:
            if r["tier"] != "knockout":
                continue
            self.assertIn(r["knockout_part"], [p["id"] for p in r["parts"]])
            if r["id"] != "h1_business_associate_agreement":
                self.assertIn("knockout_match", r)
                self.assertNotIn("knockout_keywords", r)

    def test_reference_logic(self):
        ref._checks(self.new)  # raises AssertionError on any failure


if __name__ == "__main__":
    unittest.main()
