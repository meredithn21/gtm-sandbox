"""Tests for the improvement steps per gate. Run with:  python -m unittest discover tests"""

import unittest

from src.report import DRAFT, FALLBACK_STEP, MAX_STEPS, build_steps, load_parts, missing_parts

PARTS = {
    "data_handling": [
        {"id": "regions", "name": "Data regions", "keywords": ["region", "regions"], "step": "Name the regions."},
        {"id": "export", "name": "Data export", "keywords": ["export"], "step": "Document export."},
        {"id": "deletion", "name": "Data deletion", "keywords": ["delete", "deletion"], "step": "Document deletion."},
    ],
    "pricing": [
        {"id": "unit_price", "name": "Price", "keywords": ["$"], "step": "Publish the price."},
        {"id": "billing_terms", "name": "Billing", "keywords": ["billed"], "step": "State billing terms."},
    ],
    # A gate with four parts, to prove the cap.
    "wide": [{"id": f"p{i}", "name": f"Part {i}", "keywords": [f"kw{i}"], "step": f"Step {i}."} for i in range(4)],
}


def rnd(rule_id, verdict, quotes=(), must_have=True, reason="Model text."):
    """A round whose quotes all verified (pass `(text, False)` for an unverified one)."""
    qs = [{"text": q, "verified": True} if isinstance(q, str) else {"text": q[0], "verified": q[1]} for q in quotes]
    verified = sum(q["verified"] for q in qs)
    return {"rule_id": rule_id, "must_have": must_have, "verdict": verdict,
            "quote_check": None if verdict is None else {
                "status": "supported" if verified else "not_published", "verified_count": verified, "quotes": qs},
            "buyer": {"reply": {"reason": reason}}}


def gates(*rounds):
    return {g["rule_id"]: g for g in build_steps({"rules": [], "rounds": list(rounds)}, PARTS)}


class StepCount(unittest.TestCase):
    def test_met_gate_gets_zero_steps(self):
        g = gates(rnd("pricing", "pass", ["$10.99 per user, billed annually"]))["pricing"]
        self.assertTrue(g["met"])
        self.assertEqual(g["steps"], [])

    def test_partial_or_not_met_gets_at_least_one_step(self):
        for verdict, quotes in [("partial", ["Export and delete data anytime"]), ("fail", []),
                                ("unverified", [("Data stored in EU regions", False)])]:
            with self.subTest(verdict=verdict):
                self.assertGreaterEqual(len(gates(rnd("data_handling", verdict, quotes))["data_handling"]["steps"]), 1)

    def test_one_step_per_missing_part(self):
        g = gates(rnd("data_handling", "partial", ["Export and delete data anytime"]))["data_handling"]
        self.assertEqual(g["missing_parts"], ["regions"])
        self.assertEqual([s["text"] for s in g["steps"]], ["Name the regions."])

    def test_not_published_gets_a_step_for_every_part(self):
        g = gates(rnd("data_handling", "fail"))["data_handling"]
        self.assertEqual([s["part"] for s in g["steps"]], ["regions", "export", "deletion"])

    def test_unverified_quotes_do_not_count_as_present(self):
        g = gates(rnd("data_handling", "partial", ["Export your data", ("Stored in US regions", False)]))["data_handling"]
        self.assertIn("regions", g["missing_parts"])

    def test_no_gate_exceeds_three_steps(self):
        g = gates(rnd("wide", "fail"))["wide"]
        self.assertEqual(len(g["missing_parts"]), 4)
        self.assertEqual(len(g["steps"]), MAX_STEPS)

    def test_every_step_maps_to_a_missing_part(self):
        for r in [rnd("data_handling", "fail"), rnd("data_handling", "partial", ["Export it"]), rnd("wide", "fail")]:
            g = gates(r)[r["rule_id"]]
            for step in g["steps"]:
                self.assertIn(step["part"], g["missing_parts"])

    def test_unmet_with_no_missing_part_gets_the_fallback_step(self):
        quotes = ["Data stays in EU regions", "Export it", "Delete it on request"]
        g = gates(rnd("data_handling", "partial", quotes))["data_handling"]
        self.assertEqual(g["missing_parts"], [])
        self.assertEqual([(s["part"], s["text"]) for s in g["steps"]], [(None, FALLBACK_STEP)])

    def test_pass_overruled_by_the_quote_check_is_not_met(self):
        g = gates(rnd("pricing", "pass", [("$10.99", False)]))["pricing"]
        self.assertFalse(g["met"])
        self.assertEqual([s["part"] for s in g["steps"]], ["unit_price", "billing_terms"])

    def test_agent_error_gets_no_steps(self):
        self.assertEqual(gates(rnd("pricing", None))["pricing"]["steps"], [])


class StepContent(unittest.TestCase):
    def test_nice_to_have_rules_get_no_block(self):
        self.assertNotIn("uptime", gates(rnd("uptime", "partial", must_have=False)))

    def test_step_text_comes_from_the_rulebook_only(self):
        g = gates(rnd("pricing", "fail", reason="They hid prices."))["pricing"]
        self.assertEqual([s["text"] for s in g["steps"]], ["Publish the price.", "State billing terms."])
        self.assertTrue(all("hid" not in s["text"] for s in g["steps"]))   # model text never enters a step
        self.assertEqual(g["buyer_reason"], "They hid prices.")            # shown separately as context

    def test_every_step_starts_as_a_draft_with_its_own_id(self):
        steps = gates(rnd("data_handling", "fail"))["data_handling"]["steps"]
        self.assertTrue(all(s["review_status"] == DRAFT for s in steps))
        self.assertEqual(len({s["id"] for s in steps}), len(steps))

    def test_keywords_match_whole_words_but_symbols_anywhere(self):
        parts = [{"id": "eu", "name": "EU", "keywords": ["eu"], "step": "."},
                 {"id": "usd", "name": "$", "keywords": ["$"], "step": "."}]
        self.assertEqual([p["id"] for p in missing_parts(parts, ["Jobs wait in a queue. $10.99"])], ["eu"])


class Rulebook(unittest.TestCase):
    def test_must_have_gates_define_their_parts(self):
        parts = load_parts()
        self.assertEqual({k: len(v) for k, v in parts.items()},
                         {"security_cert": 2, "pricing": 3, "data_handling": 3})
        for rule_parts in parts.values():
            for p in rule_parts:
                self.assertTrue(p["keywords"] and p["step"] and p["name"])


if __name__ == "__main__":
    unittest.main()


class BuyerConfigTest(unittest.TestCase):
    def test_buyer_requirements_are_placeholders_with_a_tier(self):
        from src.report import buyer_config
        config = buyer_config()
        self.assertTrue(config["buyer_requirements"])
        for item in config["buyer_requirements"]:
            self.assertTrue(item["placeholder"])
            self.assertIn(item["tier"], ("required", "preferred", "industry"))
            for key in ("id", "name", "question", "evidence", "plain"):
                self.assertTrue(item[key], key)
        self.assertEqual(config["verdict_rule"]["eligible_when_all_met"], "required")

    def test_buyer_requirements_are_not_engine_rules(self):
        from src.report import buyer_config, yaml_rules
        rule_ids = {r["id"] for r in yaml_rules()}
        self.assertFalse(rule_ids & {item["id"] for item in buyer_config()["buyer_requirements"]})
