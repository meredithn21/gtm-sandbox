"""Live demo tests: no network, no model calls. A fake call_llm stands in for both agents."""

import json
import os
import re
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import HTTPServer
from unittest import mock

from src import agents
from src.ingest import load_passages
from src.live import LiveRequestError, allowed_vendors, live_options, run_live
from src.llm import LLMResult

VENDOR, RULE = "truv", "c3_security_audit"


def _result(text):
    return LLMResult(text=text, provider="fake", model="fake-1", input_tokens=10, output_tokens=5,
                     seconds=0.01, temperature_applied=False, list_cost_usd=None)


def _page_quote():
    pages = load_passages(VENDOR)[0]["pages"]
    source, text = next(iter(pages.items()))
    words = text.split()
    return source, " ".join(words[40:50])


def fake_llm(quote_text, source, buyer_verdict="pass"):
    """Seller quotes `quote_text`; buyer answers `buyer_verdict`."""
    def call(provider, model, system, messages, temperature=0.0, timeout=300):
        prompt = messages[-1]["content"] if messages else ""
        rule_id = re.search(r"Rule id: (\S+)", messages[0]["content"]).group(1)
        if system is agents.SELLER_SYSTEM:
            return _result(json.dumps({"rule_id": rule_id, "published": True, "answer": "Yes.",
                                       "quotes": [{"text": quote_text, "source": source}]}))
        return _result(json.dumps({"rule_id": rule_id, "verdict": buyer_verdict, "reason": "ok",
                                   "follow_up": None, "gated": False}))
    return call


class RunLiveTests(unittest.TestCase):
    def test_met_needs_a_verified_quote(self):
        source, quote = _page_quote()
        with mock.patch.object(agents, "call_llm", fake_llm(quote, source)):
            out = run_live(VENDOR, [RULE])
        row = out["rules"][0]
        self.assertEqual((row["state"], row["verdict"], row["met"]), ("done", "pass", True))
        self.assertEqual((row["quotes_verified"], row["quotes_total"]), (1, 1))

    def test_buyer_pass_with_invented_quote_is_not_met(self):
        # The harmful-error case (X7): the seller "recalls" a certification the page never states.
        source, _ = _page_quote()
        with mock.patch.object(agents, "call_llm", fake_llm("We hold ISO 27001 and SOC 2 Type II.", source)):
            row = run_live(VENDOR, [RULE])["rules"][0]
        self.assertEqual(row["verdict"], "pass")
        self.assertFalse(row["met"])
        self.assertTrue(row["buyer_pass_overruled"])
        self.assertEqual(row["quotes_verified"], 0)

    def test_rejects_unlisted_vendor_unknown_rule_duplicates_and_too_many(self):
        for vendor, rules in [("not_a_vendor", [RULE]), (VENDOR, ["not_a_rule"]), (VENDOR, []), (VENDOR, [RULE, RULE])]:
            with self.assertRaises(LiveRequestError):
                run_live(vendor, rules)
        ids = [r["id"] for r in next(v for v in live_options()["vendors"] if v["folder"] == VENDOR)["rules"]]
        with mock.patch.dict(os.environ, {"LIVE_MAX_RULES": "2"}), self.assertRaises(LiveRequestError):
            run_live(VENDOR, ids[:3])

    def test_a_failed_model_call_gives_an_error_row_not_a_verdict(self):
        def boom(*a, **k):
            raise RuntimeError("api.example.com returned HTTP 500: secret detail")
        with mock.patch.object(agents, "call_llm", boom):
            row = run_live(VENDOR, [RULE])["rules"][0]
        self.assertEqual((row["state"], row["verdict"], row["met"]), ("error", None, None))
        self.assertNotIn("secret", json.dumps(row))

    def test_a_slow_rule_times_out_without_a_verdict(self):
        source, quote = _page_quote()
        inner = fake_llm(quote, source)
        def slow(*a, **k):
            time.sleep(1.0)
            return inner(*a, **k)
        with mock.patch.object(agents, "call_llm", slow):
            started = time.monotonic()
            row = run_live(VENDOR, [RULE], budget=0.1)["rules"][0]
        self.assertLess(time.monotonic() - started, 0.8)
        self.assertEqual((row["state"], row["verdict"], row["met"]), ("timeout", None, None))

    def test_practice_vendors_are_not_offered(self):
        self.assertNotIn("asana", allowed_vendors())


class ApiTests(unittest.TestCase):
    def setUp(self):
        from api.live import handler
        self.server = HTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}/api/live"
        self.addCleanup(self.server.shutdown)

    def call(self, method="POST", body=None, code=None):
        headers = {"content-type": "application/json"}
        if code:
            headers["x-demo-code"] = code
        req = urllib.request.Request(self.url, data=json.dumps(body or {}).encode() if method == "POST" else None,
                                     headers=headers, method=method)
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_off_by_default(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertEqual(self.call("GET")[0], 503)
            self.assertEqual(self.call(body={"vendor": VENDOR, "rules": [RULE]}, code="x")[0], 503)

    def test_needs_the_demo_code(self):
        with mock.patch.dict(os.environ, {"LIVE_ENABLED": "1", "LIVE_DEMO_CODE": "right"}, clear=True):
            self.assertEqual(self.call(body={"vendor": VENDOR, "rules": [RULE]}, code="wrong")[0], 401)
            self.assertEqual(self.call(body={"vendor": VENDOR, "rules": [RULE]})[0], 401)

    def test_options_and_bad_request(self):
        with mock.patch.dict(os.environ, {"LIVE_ENABLED": "1", "LIVE_DEMO_CODE": "right"}, clear=True):
            status, data = self.call("GET")
            self.assertEqual(status, 200)
            self.assertTrue(data["vendors"])
            status, data = self.call(body={"vendor": "nope", "rules": [RULE]}, code="right")
            self.assertEqual(status, 400)

    def test_a_good_request_returns_rows(self):
        source, quote = _page_quote()
        with mock.patch.dict(os.environ, {"LIVE_ENABLED": "1", "LIVE_DEMO_CODE": "right"}, clear=True), \
                mock.patch.object(agents, "call_llm", fake_llm(quote, source)):
            status, data = self.call(body={"vendor": VENDOR, "rules": [RULE]}, code="right")
        self.assertEqual(status, 200)
        self.assertEqual(data["rules"][0]["met"], True)


if __name__ == "__main__":
    unittest.main()
