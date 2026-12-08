"""Live demo tests: no network, no model calls. A fake call_llm stands in for both agents."""

import contextlib
import io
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
import src.live as live
from src.ingest import load_passages
from src.live import LiveRequestError, allowed_vendors, live_options, run_live
import src.llm as llm
from src.llm import LLMResult

VENDOR, RULE = "truv", "c3_security_audit"
# Rulebook v0.5 needs the rule's evidence pieces for Met, so the Met cases quote Truv's encryption line.
MET_RULE = "c5_encryption"
MET_QUOTE = ("pages/consumer_lending.md", "All borrower data is encrypted using industry-leading protocols including "
             "Advanced Encryption Standard (AES-256) and Transport Layer Security (TLS).")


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
        source, quote = MET_QUOTE
        with mock.patch.object(agents, "call_llm", fake_llm(quote, source)):
            out = run_live(VENDOR, [MET_RULE])
        row = out["rules"][0]
        self.assertEqual((row["state"], row["verdict"], row["met"], row["status"]), ("done", "pass", True, "met"))
        self.assertEqual((row["quotes_verified"], row["quotes_total"]), (1, 1))

    def test_uses_rulebook_v05_like_the_saved_runs(self):
        # A verified quote with none of the rule's evidence pieces is not Met under v0.5, even on a buyer pass.
        source, quote = _page_quote()
        with mock.patch.object(agents, "call_llm", fake_llm(quote, source)):
            out = run_live(VENDOR, [RULE])
        self.assertEqual(out["rulebook"]["path"], "config/rulebooks/regulated_v0.5.yaml")
        row = out["rules"][0]
        self.assertEqual((row["quotes_verified"], row["met"], row["status_rule"]), (1, False, "v0.5"))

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
        from api.live import _recent, handler
        _recent.clear()  # the rate limit is per process; each test starts fresh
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
        source, quote = MET_QUOTE
        with mock.patch.dict(os.environ, {"LIVE_ENABLED": "1", "LIVE_DEMO_CODE": "right"}, clear=True), \
                mock.patch.object(agents, "call_llm", fake_llm(quote, source)):
            status, data = self.call(body={"vendor": VENDOR, "rules": [MET_RULE]}, code="right")
        self.assertEqual(status, 200)
        self.assertEqual(data["rules"][0]["met"], True)


def provider_fake(quote, source, seen=None):
    """Stands in for src.llm._post_json: Anthropic URL = seller, OpenAI URL = buyer."""
    def post(url, headers, body, timeout):
        prompt = body["messages"][0]["content"] if "anthropic" in url else body["input"][0]["content"]
        if "Rule id:" not in prompt:  # the key check: a plain "ok" reply
            if seen is not None:
                seen.append((url, headers.get("x-api-key") or headers.get("authorization"), body.get("model")))
            if "anthropic" in url:
                return {"content": [{"type": "text", "text": "ok"}], "model": "claude-test", "usage": {}}, 0.01
            return {"status": "completed", "model": "gpt-test", "usage": {},
                    "output": [{"type": "message", "content": [{"type": "output_text", "text": "ok"}]}]}, 0.01
        if "anthropic" in url:
            rule_id = re.search(r"Rule id: (\S+)", body["messages"][0]["content"]).group(1)
            reply = {"rule_id": rule_id, "published": True, "answer": "Yes.", "quotes": [{"text": quote, "source": source}]}
            data = {"content": [{"type": "text", "text": json.dumps(reply)}], "model": "claude-test",
                    "usage": {"input_tokens": 1, "output_tokens": 1}}
            used = headers.get("x-api-key")
        else:
            rule_id = re.search(r"Rule id: (\S+)", body["input"][0]["content"]).group(1)
            reply = {"rule_id": rule_id, "verdict": "pass", "reason": "ok", "follow_up": None, "gated": False}
            data = {"status": "completed", "model": "gpt-test", "usage": {"input_tokens": 1, "output_tokens": 1},
                    "output": [{"type": "message", "content": [{"type": "output_text", "text": json.dumps(reply)}]}]}
            used = headers.get("authorization")
        if seen is not None:
            seen.append((url, used, body.get("model")))
        return data, 0.01
    return post


class PastedKeyTests(unittest.TestCase):
    A_KEY, O_KEY = "sk-ant-TESTKEY-aaaaaaaa", "sk-TESTKEY-bbbbbbbb"
    HEADERS = {"x-anthropic-key": A_KEY, "x-openai-key": O_KEY, "x-anthropic-model": "claude-test", "x-openai-model": "gpt-test"}

    def setUp(self):
        from api.live import _recent, handler
        _recent.clear()  # the rate limit is per process; each test starts fresh
        self.server = HTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}/api/live"
        self.addCleanup(self.server.shutdown)

    def post(self, body, headers=None):
        h = {"content-type": "application/json", **(headers if headers is not None else self.HEADERS)}
        req = urllib.request.Request(self.url, data=json.dumps(body).encode(), headers=h, method="POST")
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, r.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()

    def env(self, **extra):
        return mock.patch.dict(os.environ, {"LIVE_ENABLED": "1", **extra}, clear=True)

    def test_pasted_keys_run_a_test_without_a_demo_code_and_are_not_stored_or_returned(self):
        source, quote = MET_QUOTE
        seen = []
        with self.env(), mock.patch.object(llm, "_post_json", provider_fake(quote, source, seen)):
            status, text = self.post({"vendor": VENDOR, "rules": [MET_RULE]})
            self.assertNotIn("ANTHROPIC_API_KEY", os.environ)
            self.assertNotIn("OPENAI_API_KEY", os.environ)
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(text)["rules"][0]["met"])
        self.assertNotIn(self.A_KEY, text)
        self.assertNotIn(self.O_KEY, text)
        by_url = {u: (k, m) for u, k, m in seen}
        self.assertEqual(by_url["https://api.anthropic.com/v1/messages"], (self.A_KEY, "claude-test"))
        self.assertEqual(by_url["https://api.openai.com/v1/responses"], (f"Bearer {self.O_KEY}", "gpt-test"))

    def test_two_requests_never_see_each_others_keys(self):
        seen = {}
        def post(url, headers, body, timeout):
            time.sleep(0.05)  # let the threads overlap
            seen.setdefault(threading.current_thread().name, []).append(headers.get("x-api-key"))
            return {"content": [{"type": "text", "text": "x"}], "usage": {}}, 0.0
        def call(key):
            with llm.request_keys({"ANTHROPIC_API_KEY": key, "ANTHROPIC_MODEL": "m"}):
                llm.call_llm("anthropic_api", None, "s", [{"role": "user", "content": "u"}])
        with mock.patch.object(llm, "_post_json", post), mock.patch.dict(os.environ, {}, clear=True):
            threads = [threading.Thread(target=call, args=(f"key-number-{i}",), name=f"t{i}") for i in range(4)]
            [t.start() for t in threads]
            [t.join() for t in threads]
        for i in range(4):
            self.assertEqual(seen[f"t{i}"], [f"key-number-{i}"])

    def test_check_reports_each_provider_without_echoing_a_key(self):
        def post(url, headers, body, timeout):
            if "openai" in url:
                raise RuntimeError(f"api.openai.com returned HTTP 401: Incorrect API key provided: {self.O_KEY}")
            return {"content": [{"type": "text", "text": "ok"}], "model": "claude-test", "usage": {}}, 0.01
        err = io.StringIO()
        with self.env(), mock.patch.object(llm, "_post_json", post), contextlib.redirect_stderr(err):
            status, text = self.post({"action": "check"})
        out = json.loads(text)
        self.assertEqual(status, 200)
        self.assertTrue(out["anthropic"]["ok"])
        self.assertEqual(out["openai"], {"ok": False, "error": "The provider rejected this key.", "seconds": out["openai"]["seconds"]})
        self.assertNotIn(self.O_KEY, text + err.getvalue())

    def test_a_failed_run_logs_no_key(self):
        def post(url, headers, body, timeout):
            raise RuntimeError(f"{url} returned HTTP 500: echo {self.A_KEY} and {self.O_KEY}")
        err = io.StringIO()
        with self.env(), mock.patch.object(llm, "_post_json", post), contextlib.redirect_stderr(err):
            status, text = self.post({"vendor": VENDOR, "rules": [RULE]})
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(text)["rules"][0]["state"], "error")
        self.assertNotIn(self.A_KEY, text + err.getvalue())
        self.assertNotIn(self.O_KEY, text + err.getvalue())

    def test_missing_keys_give_a_clear_check_result_not_a_crash(self):
        with self.env():
            status, text = self.post({"action": "check"}, headers={})
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(text)["anthropic"]["error"], "No key entered.")

    def test_blank_model_names_use_the_defaults_and_pasted_names_win(self):
        source, quote = _page_quote()
        defaults = live.load_settings()
        for headers, want in (({"x-anthropic-key": self.A_KEY, "x-openai-key": self.O_KEY},
                               [defaults["seller"]["model"], defaults["buyer"]["model"]]),
                              (self.HEADERS, ["claude-test", "gpt-test"])):
            seen = []
            with self.env(), mock.patch.object(llm, "_post_json", provider_fake(quote, source, seen)):
                status, text = self.post({"action": "check"}, headers=headers)
            self.assertEqual(status, 200)
            self.assertTrue(all(r["ok"] for r in json.loads(text).values()))
            self.assertEqual([m for _, _, m in seen], want)

    def test_missing_model_name_is_named_when_there_is_no_default(self):
        no_defaults = {**live.load_settings(), "seller": {"provider": "anthropic_api", "model": None},
                       "buyer": {"provider": "openai_api", "model": None}}
        with self.env(), mock.patch.object(live, "load_settings", return_value=no_defaults):
            status, text = self.post({"action": "check"}, headers={"x-anthropic-key": self.A_KEY, "x-openai-key": self.O_KEY})
        self.assertEqual(status, 200)
        self.assertEqual([json.loads(text)[p]["error"] for p in ("anthropic", "openai")], ["No model name entered."] * 2)

    def test_malformed_key_header_is_rejected(self):
        with self.env():
            status, _ = self.post({"action": "check"}, headers={"x-anthropic-key": "has a space in it"})
        self.assertEqual(status, 400)

    def test_demo_code_is_only_required_when_one_is_set(self):
        with self.env(LIVE_DEMO_CODE="right"):
            self.assertEqual(self.post({"action": "check"})[0], 401)
            self.assertEqual(self.post({"action": "check"}, headers={**self.HEADERS, "x-demo-code": "right"})[0], 200)
        with self.env():
            req = urllib.request.Request(self.url)
            with urllib.request.urlopen(req) as r:
                self.assertFalse(json.loads(r.read())["requires_code"])


if __name__ == "__main__":
    unittest.main()
