"""Local stand-in for the Vercel deployment: serves dashboard/ and routes /api/live to api/live.py's handler.

For trying the live test on your own machine before the demo. No Vercel needed. It listens on 127.0.0.1 only.

  LIVE_ENABLED=1 python -m tools.dev_live_server            # http://127.0.0.1:8787/#settings
  LIVE_ENABLED=1 python -m tools.dev_live_server --port 9000
  LIVE_ENABLED=1 python -m tools.dev_live_server --fake     # rehearsal: no model calls (see below)

--fake replaces the two model APIs with a stand-in, for rehearsing the pages and their error messages without
keys or cost. The stand-in seller quotes the first sentence of the first passage it was given (so the quote check
passes), the stand-in buyer always says "partial", and the model names read "fake-seller" / "fake-buyer". Paste any
key; a key containing "wrong" gets HTTP 401, a model name containing "bad" gets HTTP 404, and FAKE_DELAY (seconds,
default 0.5) slows every call, for the timeout case. Fake results are not evidence about any vendor.

Keys are pasted on #settings, as on the real site, or read from ANTHROPIC_API_KEY / OPENAI_API_KEY (and the
model names) in this shell. The request log prints the method, path and status only: never headers, so a
pasted key is never printed.
"""

from __future__ import annotations

import argparse
import http.server
import json
import os
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from api import live as live_api  # noqa: E402
from src import llm  # noqa: E402

API_PATH = "/api/live"


class DevHandler(live_api.handler, http.server.SimpleHTTPRequestHandler):
    """Static files from dashboard/, and the live function at /api/live (same code Vercel runs)."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / "dashboard"), **kwargs)

    def _is_api(self) -> bool:
        return self.path.split("?", 1)[0].rstrip("/") == API_PATH

    def do_GET(self) -> None:
        if self._is_api():
            return live_api.handler.do_GET(self)
        return http.server.SimpleHTTPRequestHandler.do_GET(self)

    def do_POST(self) -> None:
        if self._is_api():
            return live_api.handler.do_POST(self)
        self.send_error(404)

    def do_OPTIONS(self) -> None:
        if self._is_api():
            return live_api.handler.do_OPTIONS(self)
        self.send_error(404)

    def end_headers(self) -> None:
        if not self._is_api():
            self.send_header("cache-control", "no-store")  # always the files on disk, so edits show on reload
        super().end_headers()


def fake_post(url: str, headers: dict, body: dict, timeout: int) -> tuple[dict, float]:
    """Stands in for src.llm._post_json in --fake mode. No network; never a "pass"."""
    host = url.split("/")[2]
    anthropic = "anthropic" in host
    key = headers.get("x-api-key") or headers.get("authorization", "").removeprefix("Bearer ")
    time.sleep(float(os.environ.get("FAKE_DELAY", "0.5")))
    if "wrong" in key:
        raise RuntimeError(f"{host} returned HTTP 401: authentication_error: fake wrong key")
    if "bad" in (body.get("model") or ""):
        raise RuntimeError(f"{host} returned HTTP 404: not_found_error: fake unknown model")
    prompt = body["messages"][0]["content"] if anthropic else body["input"][0]["content"]
    if "Rule id:" not in prompt:  # the key check
        text = "ok"
    elif anthropic:
        rule_id = re.search(r"Rule id: (\S+)", prompt).group(1)
        found = re.search(r"--- (\S+) ---\n(.+?)(?:\.\s|\n|$)", prompt)
        quotes = [{"text": found.group(2).strip(), "source": found.group(1)}] if found else []
        text = json.dumps({"rule_id": rule_id, "published": bool(quotes), "answer": "Stand-in seller (rehearsal mode).",
                           "quotes": quotes})
    else:
        rule_id = re.search(r"Rule id: (\S+)", prompt).group(1)
        text = json.dumps({"rule_id": rule_id, "verdict": "partial", "gated": False, "follow_up": None,
                           "reason": "Stand-in buyer (rehearsal mode): no model judged this rule."})
    if anthropic:
        return {"type": "message", "content": [{"type": "text", "text": text}], "model": "fake-seller",
                "stop_reason": "end_turn", "usage": {"input_tokens": 0, "output_tokens": 0}}, 0.5
    return {"status": "completed", "model": "fake-buyer", "usage": {"input_tokens": 0, "output_tokens": 0},
            "output": [{"type": "message", "content": [{"type": "output_text", "text": text}]}]}, 0.5


def main() -> None:
    parser = argparse.ArgumentParser(description="Serve the dashboard and the live test function locally.")
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument("--fake", action="store_true", help="no model calls: stand-in seller and buyer (rehearsal)")
    args = parser.parse_args()
    if args.fake:
        llm._post_json = fake_post
        print("Fake mode: no model calls. Results are stand-ins, not evidence.")
    if os.environ.get("LIVE_ENABLED") != "1":
        print("Note: LIVE_ENABLED is not 1, so /api/live will answer 503 (switched off).")
    server = http.server.ThreadingHTTPServer(("127.0.0.1", args.port), DevHandler)
    print(f"Serving dashboard/ and {API_PATH} at http://127.0.0.1:{args.port}/  (Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
