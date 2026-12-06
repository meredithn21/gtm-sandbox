"""The API providers in src/llm.py against the providers' response shapes. No network calls.

The fixtures follow the shapes in the providers' API documentation (Anthropic Messages, OpenAI Responses).
They were NOT captured from a live call: real calls were skipped for this pass, so re-check them against a
real response before relying on them.
"""

import io
import json
import unittest
import urllib.error
from unittest import mock

from src import llm

KEY = "sk-test-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123"
KEYS = {"ANTHROPIC_API_KEY": KEY, "OPENAI_API_KEY": KEY, "ANTHROPIC_MODEL": "claude-test", "OPENAI_MODEL": "gpt-test"}

ANTHROPIC_OK = {
    "id": "msg_01", "type": "message", "role": "assistant", "model": "claude-test",
    "content": [{"type": "text", "text": "hello from the sandbox"}],
    "stop_reason": "end_turn", "stop_sequence": None,
    "usage": {"input_tokens": 12, "output_tokens": 6, "cache_creation_input_tokens": 0, "cache_read_input_tokens": 3},
}
OPENAI_OK = {
    "id": "resp_01", "object": "response", "status": "completed", "model": "gpt-test",
    "error": None, "incomplete_details": None,
    "output": [
        {"type": "reasoning", "id": "rs_01", "summary": []},
        {"type": "message", "id": "msg_01", "status": "completed", "role": "assistant",
         "content": [{"type": "output_text", "text": "hello from the sandbox", "annotations": []}]},
    ],
    "usage": {"input_tokens": 20, "input_tokens_details": {"cached_tokens": 0},
              "output_tokens": 30, "output_tokens_details": {"reasoning_tokens": 24}, "total_tokens": 50},
}


class _Response(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def reply(payload):
    return mock.patch.object(llm.urllib.request, "urlopen", return_value=_Response(json.dumps(payload).encode()))


def http_error(code, payload):
    err = urllib.error.HTTPError("https://api.example/x", code, "error", {}, io.BytesIO(json.dumps(payload).encode()))
    return mock.patch.object(llm.urllib.request, "urlopen", side_effect=err)


def call(provider):
    with llm.request_keys(KEYS):
        return llm.call_llm(provider, None, "system", [{"role": "user", "content": "hi"}])


class Anthropic(unittest.TestCase):
    def test_text_model_and_tokens(self):
        with reply(ANTHROPIC_OK):
            r = call("anthropic_api")
        self.assertEqual((r.text, r.model, r.input_tokens, r.output_tokens), ("hello from the sandbox", "claude-test", 15, 6))

    def test_cut_off_reply_is_an_error(self):
        with reply({**ANTHROPIC_OK, "stop_reason": "max_tokens"}), self.assertRaisesRegex(RuntimeError, "max_tokens"):
            call("anthropic_api")

    def test_wrong_key_error(self):
        body = {"type": "error", "error": {"type": "authentication_error", "message": "invalid x-api-key"}}
        with http_error(401, body), self.assertRaisesRegex(RuntimeError, "HTTP 401: authentication_error: invalid x-api-key"):
            call("anthropic_api")

    def test_unknown_model_error(self):
        body = {"type": "error", "error": {"type": "not_found_error", "message": "model: claude-nope"}}
        with http_error(404, body), self.assertRaisesRegex(RuntimeError, "HTTP 404"):
            call("anthropic_api")


class OpenAI(unittest.TestCase):
    def test_text_from_message_items_skipping_reasoning(self):
        with reply(OPENAI_OK):
            r = call("openai_api")
        self.assertEqual((r.text, r.model, r.input_tokens, r.output_tokens), ("hello from the sandbox", "gpt-test", 20, 30))

    def test_request_sends_store_false_and_no_temperature(self):
        with reply(OPENAI_OK) as urlopen:
            call("openai_api")
        body = json.loads(urlopen.call_args[0][0].data)
        self.assertEqual((body["store"], "temperature" in body), (False, False))

    def test_incomplete_response_is_an_error(self):
        payload = {**OPENAI_OK, "status": "incomplete", "incomplete_details": {"reason": "max_output_tokens"}}
        with reply(payload), self.assertRaisesRegex(RuntimeError, "incomplete: max_output_tokens"):
            call("openai_api")

    def test_failed_response_is_an_error(self):
        payload = {**OPENAI_OK, "status": "failed", "error": {"code": "server_error", "message": "Something broke"}, "output": []}
        with reply(payload), self.assertRaisesRegex(RuntimeError, "failed: Something broke"):
            call("openai_api")

    def test_refusal_is_an_error_not_empty_text(self):
        payload = {**OPENAI_OK, "output": [{"type": "message", "role": "assistant",
                                            "content": [{"type": "refusal", "refusal": "I can't help with that."}]}]}
        with reply(payload), self.assertRaisesRegex(RuntimeError, "refused"):
            call("openai_api")

    def test_wrong_key_error_never_carries_the_masked_key(self):
        body = {"error": {"message": "Incorrect API key provided: sk-test-****************0123. You can find your API key at "
                                     "https://platform.openai.com/account/api-keys.",
                          "type": "invalid_request_error", "param": None, "code": "invalid_api_key"}}
        with http_error(401, body), self.assertRaises(RuntimeError) as caught:
            call("openai_api")
        message = str(caught.exception)
        self.assertIn("HTTP 401: invalid_api_key", message)
        self.assertNotIn("sk-", message)
        self.assertNotIn("0123", message)


if __name__ == "__main__":
    unittest.main()
