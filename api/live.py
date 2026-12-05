"""Vercel Python function for the live demo test (the dashboard's #live page calls it).

GET  /api/live   the vendors and rules a live test can use. No secrets.
POST /api/live   {"vendor": "truv", "rules": ["c3_security_audit"]} with header X-Demo-Code.

Off unless LIVE_ENABLED=1 and LIVE_DEMO_CODE is set (the kill switch is turning either off).
Keys come from ANTHROPIC_API_KEY, OPENAI_API_KEY, ANTHROPIC_MODEL and OPENAI_MODEL in the Vercel
project's environment variables. Only vendors saved in data/vendors can be tested: nothing here
browses the web or takes a URL.
"""

from __future__ import annotations

import hmac
import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.live import LiveRequestError, live_options, run_live  # noqa: E402

MAX_BODY = 2_000
WINDOW, LIMIT = 60, 6          # at most 6 tests a minute per warm instance (a speed bump, not a cap)
_recent: list[float] = []


def _enabled() -> bool:
    return os.environ.get("LIVE_ENABLED") == "1" and bool(os.environ.get("LIVE_DEMO_CODE"))


class handler(BaseHTTPRequestHandler):
    def _send(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("cache-control", "no-store")
        origin = os.environ.get("LIVE_ALLOWED_ORIGIN")  # only needed if the page is on another domain
        if origin:
            self.send_header("access-control-allow-origin", origin)
            self.send_header("access-control-allow-headers", "content-type, x-demo-code")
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
        code = self.headers.get("x-demo-code", "")
        if not hmac.compare_digest(code.encode(), os.environ["LIVE_DEMO_CODE"].encode()):
            return self._send(401, {"error": "Wrong demo code."})
        now = time.time()
        _recent[:] = [t for t in _recent if now - t < WINDOW]
        if len(_recent) >= LIMIT:
            return self._send(429, {"error": "Too many tests just now. Wait a minute."})
        _recent.append(now)
        try:
            size = int(self.headers.get("content-length", "0"))
            if size > MAX_BODY:
                return self._send(413, {"error": "Request too large."})
            data = json.loads(self.rfile.read(size) or b"{}")
            vendor, rules = data.get("vendor"), data.get("rules")
            if not isinstance(vendor, str) or not isinstance(rules, list) or not all(isinstance(r, str) for r in rules):
                raise LiveRequestError("Send a vendor and a list of rules.")
            self._send(200, run_live(vendor, rules))
        except LiveRequestError as exc:
            self._send(400, {"error": str(exc)})
        except json.JSONDecodeError:
            self._send(400, {"error": "Send JSON."})
        except Exception as exc:  # never return provider messages or stack traces to the browser
            print(f"[live] run failed: {exc}", file=sys.stderr, flush=True)
            self._send(500, {"error": "The live test failed. Try again, or use the saved run."})
