"""Tests for the test runner, with stand-in agents (no model calls) and sample labels.

Run with:  python -m unittest discover tests
"""

import csv
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from src import run_tests
from src.run_tests import COLUMNS, compare, decision, sandbox_verdicts
from tests.test_decision import fake_llm


from tests import archive


def setUpModule():
    archive.start()


def tearDownModule():
    archive.stop()

RULES = [
    {"id": "security_cert", "must_have": True},
    {"id": "pricing", "must_have": True},
    {"id": "uptime", "must_have": False},
]


class Definitions(unittest.TestCase):
    def test_decision_matches_the_scoring_rule(self):
        self.assertEqual(decision(RULES, {"security_cert": "pass", "pricing": "pass", "uptime": "fail"}), "shortlisted")
        self.assertEqual(decision(RULES, {"security_cert": "pass", "pricing": "partial", "uptime": "pass"}),
                         "rejected at round 2 (pricing)")

    def test_pass_where_label_is_partial_is_a_false_pass(self):
        cmp = compare({"pricing": "pass"}, {"pricing": "partial"})
        self.assertEqual(cmp["false_pass"], ["pricing"])

    def test_fail_where_label_is_pass_is_a_false_fail(self):
        cmp = compare({"pricing": "fail"}, {"pricing": "pass"})
        self.assertEqual(cmp["false_fail"], ["pricing"])

    def test_unverified_and_overruled_passes_count_as_fail(self):
        run = {"rounds": [
            {"rule_id": "a", "verdict": "unverified", "quote_check": {"verified_count": 0}},
            {"rule_id": "b", "verdict": "pass", "quote_check": {"verified_count": 0}},  # overruled by the checker
            {"rule_id": "c", "verdict": "pass", "quote_check": {"verified_count": 2}},
            {"rule_id": "d", "verdict": "partial", "quote_check": {"verified_count": 1}},
            {"rule_id": "e", "verdict": None, "quote_check": None},
        ]}
        self.assertEqual(sandbox_verdicts(run), {"a": "fail", "b": "fail", "c": "pass", "d": "partial", "e": None})


class Batch(unittest.TestCase):
    """Two repeats of Asana with a seller that quotes real text and a buyer that always passes."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        (self.tmp / "runs").mkdir()
        self.labels = self.tmp / "gold_labels.csv"
        with self.labels.open("w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["vendor", "rule_id", "label", "notes"])
            for rule, label in [("security_cert", "pass"), ("pricing", "pass"), ("integration_docs", "pass"),
                                ("uptime", "partial"), ("data_handling", "partial")]:
                w.writerow(["asana", rule, label, ""])
        setup = run_tests.SETUPS_DIR / "different_providers.yaml"
        with patch("src.agents.call_llm", side_effect=fake_llm(None)), \
             patch.object(run_tests, "LABELS", self.labels), patch("builtins.print"):
            self.batch = run_tests.run_batch(["asana"], [setup], 2, results_dir=self.tmp / "results",
                                             runs_dir=self.tmp / "runs")
        self.table = list(csv.DictReader((self.batch / "test_table.csv").read_text().splitlines()))
        self.metrics = json.loads((self.batch / "metrics.json").read_text())["metrics"]

    def test_table_has_the_assignment_columns_and_one_row_per_case(self):
        self.assertEqual(list(self.table[0].keys()), COLUMNS)
        self.assertEqual(len(self.table), 2)

    def test_expected_comes_from_labels_and_false_pass_is_flagged(self):
        row = self.table[0]
        self.assertEqual(row["Expected result"], "rejected at round 5 (data_handling)")
        self.assertEqual(row["Observed result"], "shortlisted")
        self.assertIn("FALSE PASS on uptime, data_handling", row["Consequence"])
        self.assertEqual(row["Baseline result"], "Baseline not built yet")

    def test_metrics(self):
        m = self.metrics
        self.assertEqual(m["task_success"], 1.0)
        self.assertEqual(m["sandbox"]["accuracy"], 0.6)        # 3 of 5 rules match, in both repeats
        self.assertEqual(m["sandbox"]["false_passes"], 4)      # uptime + data_handling, twice
        self.assertEqual(m["stability"]["share_unchanged"], 1.0)
        self.assertEqual(m["baseline"], {"note": "not available yet"})

    def test_rebuild_picks_up_a_baseline_without_new_model_calls(self):
        fake_baseline = lambda vendor: {r: {"result": "pass"} for r in
                                        ["security_cert", "pricing", "integration_docs", "uptime", "data_handling"]}
        entries = json.loads((self.batch / "runs.json").read_text())
        with patch("src.baseline.check_vendor", fake_baseline, create=True), \
             patch("src.agents.call_llm", side_effect=AssertionError("no model calls on rebuild")):
            m = run_tests.write_outputs(self.batch, entries, run_tests.load_labels(self.labels))
        self.assertEqual(m["baseline"]["accuracy"], 0.6)
        row = next(csv.DictReader((self.batch / "test_table.csv").read_text().splitlines()))
        self.assertEqual(row["Baseline result"], "shortlisted")


if __name__ == "__main__":
    unittest.main()
