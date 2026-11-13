"""Report statuses (src/status.py) and held fix steps (src/report.py). No model calls."""

import json
import unittest

from src.ingest import Passage
from src.report import _prepare, build_report, build_steps
from src.score import score_run
from src.ingest import load_vendor
from src.simulate import ROOT
from src.status import HOLD_REASON, labels_for, retrieval_gaps, rule_status, uncollected_pages


from tests import archive


def setUpModule():
    archive.start()


def tearDownModule():
    archive.stop()

REGIONS = {"id": "regions", "name": "Data regions", "keywords": ["region", "regions"], "step": "Name the regions."}
EXPORT = {"id": "export", "name": "Data export", "keywords": ["export"], "step": "Describe export."}
PASSAGES = [
    Passage("pages/trust.md#0", "pages/trust.md", "We encrypt everything.", "Trust"),
    Passage("pages/trust.md#1", "pages/trust.md", "Data is hosted in regions in Europe and Japan.", "Trust"),
    Passage("pages/help.md#0", "pages/help.md", "You can export a CSV.", "Help"),
]


def round_(verdict="partial", published=True, quotes=(), surfaced=("pages/trust.md#0",), gated=False):
    return {"round": 1, "rule_id": "data_handling", "must_have": True, "knockout": False, "verdict": verdict,
            "gated": gated, "seller": {"reply": {"published": published}},
            "passages": [{"id": s} for s in surfaced],
            "quote_check": {"verified_count": len(quotes), "quotes": [{"text": q, "verified": True} for q in quotes]}}


class Statuses(unittest.TestCase):
    def test_each_status(self):
        self.assertEqual(rule_status(round_("pass", quotes=["x"]), True, {}, None), "met")
        self.assertEqual(rule_status(round_("fail", gated=True), False, {}, None), "gated")
        self.assertEqual(rule_status(round_("partial"), False, {}, None), "partial")
        self.assertEqual(rule_status(round_("fail"), False, {}, None), "not_met")
        self.assertEqual(rule_status(round_("fail", published=False), False, {"regions": ["p"]}, None), "not_retrieved")
        self.assertEqual(rule_status(round_("fail", published=False), False, {}, ["dpa"]), "not_collected")
        self.assertEqual(rule_status(round_("fail", published=False), False, {}, []), "not_found")
        self.assertEqual(rule_status(round_("fail", published=False), False, {}, None), "not_found")
        self.assertIsNone(rule_status(round_(None), False, {}, None))

    def test_labels_use_the_rulebook_wording(self):
        self.assertEqual(labels_for({})["not_found"], "Not found in reviewed sources")
        self.assertEqual(labels_for({"statuses": {"not_found": {"label": "X"}}})["not_found"], "X")

    def test_retrieval_gaps_only_count_passages_the_seller_was_not_given(self):
        self.assertEqual(retrieval_gaps([REGIONS], ["pages/trust.md#0"], PASSAGES), {"regions": ["pages/trust.md#1"]})
        self.assertEqual(retrieval_gaps([REGIONS], ["pages/trust.md#1"], PASSAGES), {})
        self.assertEqual(retrieval_gaps([REGIONS], [], None), {})

    def test_uncollected_pages_need_tagged_vendor_pages(self):
        rule = {"pages": ["trust_center", "dpa", "status"]}
        self.assertIsNone(uncollected_pages(rule, {"pages": {"trust.md": {"url": "u"}}}, ["status"]))
        meta = {"pages": {"trust.md": {"types": ["trust_center"]}}}
        self.assertEqual(uncollected_pages(rule, meta, ["status"]), ["dpa"])
        meta["pages_not_found"] = ["dpa"]  # looked for, not published: not a collection gap
        self.assertEqual(uncollected_pages(rule, meta, ["status"]), [])


class HeldSteps(unittest.TestCase):
    def test_a_step_for_evidence_on_an_unsurfaced_passage_is_held_not_shown(self):
        run = {"rules": [], "rounds": [round_("partial", quotes=["Export is available."])]}
        gate = build_steps(run, {"data_handling": [REGIONS, EXPORT]}, PASSAGES)[0]
        self.assertEqual(gate["steps"], [])
        self.assertEqual([s["part"] for s in gate["held_steps"]], ["regions"])
        self.assertEqual(gate["held_steps"][0]["hold_reason"], HOLD_REASON)
        self.assertEqual(gate["held_steps"][0]["passages"], ["pages/trust.md#1"])

    def test_without_passages_nothing_is_held(self):
        run = {"rules": [], "rounds": [round_("partial", quotes=["Export is available."])]}
        gate = build_steps(run, {"data_handling": [REGIONS, EXPORT]}, [])[0]
        self.assertEqual([s["part"] for s in gate["steps"]], ["regions"])
        self.assertEqual(gate["held_steps"], [])

    def test_the_asana_regions_miss_is_held_on_the_saved_run(self):
        # Failure log entry 1: the regions passage is on the trust page but was not retrieved.
        run = json.loads((archive.RUNS / "20261024T193546Z_asana_75f352.json").read_text())
        run = _prepare(run, load_vendor("asana")["pages"])
        report = build_report(run, {})
        gate = next(g for g in report["improvements"] if g["rule_id"] == "data_handling")
        self.assertIn("regions", [s["part"] for s in gate["held_steps"]])
        self.assertNotIn("regions", [s["part"] for s in gate["steps"]])
        row = next(r for r in report["rules"] if r["rule_id"] == "data_handling")
        self.assertEqual((row["verdict"], row["met"], row["status"]), ("partial", False, "partial"))
        self.assertIn("regions", row["retrieval_gaps"])
        self.assertEqual(report["verdict"]["decision"], score_run(run)["decision"])  # statuses never change it


if __name__ == "__main__":
    unittest.main()
