"""Vercel Python function for the live demo test (the dashboard's #live and #settings pages call it).

GET  /api/live   the vendors and rules a live test can use, and whether a demo code or server keys are set.
POST /api/live   {"vendor": "truv", "rules": ["c3_security_audit"]}   run a live test.
POST /api/live   {"action": "check"}                                  one tiny call to each provider.

API keys come with the request, in headers, from the dashboard's AI Settings page. They are used for
that request and never stored, logged or returned. If a header is missing, the function falls back to
ANTHROPIC_API_KEY / OPENAI_API_KEY (and ANTHROPIC_MODEL / OPENAI_MODEL) in the environment.

  X-Anthropic-Key, X-Anthropic-Model, X-OpenAI-Key, X-OpenAI-Model
  X-Demo-Code      only needed when LIVE_DEMO_CODE is set

Off unless LIVE_ENABLED=1 (remove it to switch live tests off). Only vendors saved in data/vendors can be
tested: nothing here browses the web or takes a URL.
"""

from __future__ import annotations

import hmac
import json
import os
import re
import sys
import time
from http.server import BaseHTTPRequestHandler
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.live import LiveRequestError, check_keys, live_options, redact, run_live  # noqa: E402

MAX_BODY = 2_000
WINDOW, LIMIT = 60, 6          # at most 6 requests a minute per warm instance (a speed bump, not a cap)
_recent: list[float] = []
KEY_RE = re.compile(r"^[\x21-\x7e]{8,400}$")        # printable ASCII, no spaces
MODEL_RE = re.compile(r"^[A-Za-z0-9._:/\-]{1,100}$")
HEADERS = {"x-anthropic-key": "ANTHROPIC_API_KEY", "x-openai-key": "OPENAI_API_KEY",
           "x-anthropic-model": "ANTHROPIC_MODEL", "x-openai-model": "OPENAI_MODEL"}


def _enabled() -> bool:
    return os.environ.get("LIVE_ENABLED") == "1"


def keys_from(headers) -> dict:
    """The keys and model names in the request headers. Raises LiveRequestError if one is malformed."""
    keys = {}
    for header, name in HEADERS.items():
        value = (headers.get(header) or "").strip()
        if not value:
            continue
        ok = KEY_RE.match(value) if name.endswith("_KEY") else MODEL_RE.match(value)
        if not ok:
            raise LiveRequestError("A key or model name is not in the expected format.")
        keys[name] = value
    return keys


class handler(BaseHTTPRequestHandler):
    def _send(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("cache-control", "no-store")
        origin = os.environ.get("LIVE_ALLOWED_ORIGIN")  # only needed if the page is on another domain
        if origin:
            self.send_header("access-control-allow-origin", origin)
            self.send_header("access-control-allow-headers", "content-type, x-demo-code, " + ", ".join(HEADERS))
            self.send_header("access-control-allow-methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self._send(204, {})

    def do_GET(self) -> None:
        if not _enabled():
            return self._send(503, {"error": "Live testing is switched off."})
        try:
            self._send(200, live_options())
        except Exception as exc:
            print(f"[live] options failed: {exc}", file=sys.stderr, flush=True)
            self._send(500, {"error": "Could not load the live test options."})

    def do_POST(self) -> None:
        if not _enabled():
            return self._send(503, {"error": "Live testing is switched off."})
        expected = os.environ.get("LIVE_DEMO_CODE")
        if expected and not hmac.compare_digest(self.headers.get("x-demo-code", "").encode(), expected.encode()):
            return self._send(401, {"error": "Wrong demo code."})
        now = time.time()
        _recent[:] = [t for t in _recent if now - t < WINDOW]
        if len(_recent) >= LIMIT:
            return self._send(429, {"error": "Too many tests just now. Wait a minute."})
        _recent.append(now)
        keys = {}
        try:
            keys = keys_from(self.headers)
            size = int(self.headers.get("content-length", "0"))
            if size > MAX_BODY:
                return self._send(413, {"error": "Request too large."})
            data = json.loads(self.rfile.read(size) or b"{}")
            if data.get("action") == "check":
                return self._send(200, check_keys(keys))
            vendor, rules = data.get("vendor"), data.get("rules")
            if not isinstance(vendor, str) or not isinstance(rules, list) or not all(isinstance(r, str) for r in rules):
                raise LiveRequestError("Send a vendor and a list of rules.")
            self._send(200, run_live(vendor, rules, keys=keys))
        except LiveRequestError as exc:
            self._send(400, {"error": str(exc)})
        except json.JSONDecodeError:
            self._send(400, {"error": "Send JSON."})
        except Exception as exc:  # never return provider messages or stack traces to the browser
            print(f"[live] run failed: {redact(str(exc), keys)}", file=sys.stderr, flush=True)
            self._send(500, {"error": "The live test failed. Try again, or use the saved run."})
