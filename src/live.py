"""Live demo: run a few rules for one saved vendor, on demand, through the model APIs.

This is the same pipeline as src/simulate.py (it calls run_round), limited to a handful of rules
and to vendors whose pages are already saved in data/vendors. Nothing here browses the web.
Scoring, quote verification and the step rules are not changed: a rule is Met only when the
buyer says pass AND at least one quote is verified against the cited page (src/score.py).

A live test covers some of a vendor's rules, so it has no overall verdict, no ranking and no
fix steps. It returns one row per rule for the dashboard's Live Test page (#live).

Settings come from config/settings.live.yaml (API providers). API keys come with the request (headers, pasted
on the dashboard's AI Settings page and never stored here) or, failing that, from ANTHROPIC_API_KEY and
OPENAI_API_KEY in the environment. Environment variables:
  LIVE_MAX_RULES        most rules per test (default 3)
  LIVE_BUDGET_SECONDS   stop waiting after this long; unfinished rules return "timeout" (default 50)
  LIVE_VENDORS          comma-separated vendor folders to allow (default: every saved vendor that
                        isn't a practice vendor)
"""

from __future__ import annotations

import concurrent.futures as futures
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import yaml

from src.ingest import VENDORS_DIR, load_passages
from src.llm import call_llm, request_keys
from src.report import _rulebook_file, _vendor_json, parts_for_run, round_gaps
from src.retrieve import Retriever
from src.evaluate import evaluate
from src.rulebook import rules_for_vendor
from src.score import rule_met
from src.simulate import run_round
from src.status import labels_for, rule_status, uncollected_pages

ROOT = Path(__file__).resolve().parent.parent
LIVE_SETTINGS = ROOT / "config" / "settings.live.yaml"
LABEL = "Live test · Simulated · Text Only"


class LiveRequestError(ValueError):
    """The request is not allowed (unknown vendor or rule, too many rules). Safe to show the user."""


def max_rules() -> int:
    return int(os.environ.get("LIVE_MAX_RULES", "3"))


def load_settings() -> dict:
    return yaml.safe_load(LIVE_SETTINGS.read_text())


def allowed_vendors() -> list[str]:
    """Vendor folders a live test may use. Saved pages only; practice vendors are left out."""
    env = [v.strip() for v in os.environ.get("LIVE_VENDORS", "").split(",") if v.strip()]
    folders = sorted(p.name for p in VENDORS_DIR.iterdir() if (p / "vendor.json").exists())
    if env:
        return [v for v in env if v in folders]
    return [v for v in folders if _vendor_json({"vendor_folder": v}).get("role") != "practice"]


def _rulebook(settings: dict) -> Path | None:
    """The rulebook named in the live settings (v0.5), so a live result matches the saved v0.5 runs."""
    return ROOT / settings["rulebook"] if settings.get("rulebook") else None


def _book(vendor: str, settings: dict) -> tuple[dict, dict]:
    loaded, _ = load_passages(vendor)
    return loaded, rules_for_vendor(vendor, loaded["meta"], settings, _rulebook(settings))


def live_options(settings: dict | None = None) -> dict:
    """What the Live Test page can offer: each allowed vendor and its rules. Nothing secret."""
    settings = settings or load_settings()
    vendors = []
    for folder in allowed_vendors():
        loaded, book = _book(folder, settings)
        vendors.append({
            "folder": folder,
            "name": loaded["meta"]["name"],
            "rules": [{"id": r["id"], "code": r.get("code"), "name": r.get("name"), "tier": r.get("tier")}
                      for r in book["rules"]],
        })
    return {"max_rules": max_rules(), "label": LABEL, "vendors": vendors,
            "requires_code": bool(os.environ.get("LIVE_DEMO_CODE")),
            "server_keys": bool(os.environ.get("ANTHROPIC_API_KEY") and os.environ.get("OPENAI_API_KEY")),
            # used when no model name is pasted (names only, nothing secret)
            "default_models": {"anthropic": os.environ.get("ANTHROPIC_MODEL") or settings["seller"].get("model"),
                               "openai": os.environ.get("OPENAI_MODEL") or settings["buyer"].get("model")}}


def _row(rule: dict, round_: dict | None, met: bool | None, gaps: dict, uncollected, labels: dict,
         state: str, error: str | None) -> dict:
    row = {"rule_id": rule["id"], "code": rule.get("code"), "name": rule.get("name"), "tier": rule.get("tier"),
           "question": rule["question"], "state": state, "error": error, "verdict": None, "met": None,
           "status": None, "status_label": None, "retrieval_gaps": {}, "published": None, "answer": None,
           "quotes": [], "quotes_verified": 0, "quotes_total": 0, "buyer_reason": None,
           "buyer_pass_overruled": False, "pages_surfaced": []}
    if round_ is None:
        return row
    seller = (round_.get("seller") or {}).get("reply") or {}
    buyer = (round_.get("buyer") or {}).get("reply") or {}
    check = round_.get("quote_check") or {}
    status = rule_status(round_, bool(met), gaps, uncollected)
    row.update(
        verdict=round_.get("verdict"), met=bool(met), status=status, status_label=labels.get(status),
        retrieval_gaps=gaps, published=seller.get("published"), answer=seller.get("answer"),
        quotes=[{"text": q["text"], "source": q["source"], "verified": q["verified"], "reason": q["reason"]}
                for q in check.get("quotes", [])],
        quotes_verified=check.get("verified_count", 0), quotes_total=len(check.get("quotes", [])),
        buyer_reason=buyer.get("reason"), buyer_pass_overruled=bool(round_.get("buyer_pass_overruled")),
        pages_surfaced=(round_.get("retrieval") or {}).get("surfaced_pages", []),
    )
    if round_.get("verdict") is None:
        row.update(state="error", error="The seller or buyer gave no usable reply for this rule.")
    return row


def run_live(vendor: str, rule_ids: list[str], settings: dict | None = None, round_fn=run_round,
             budget: float | None = None, keys: dict | None = None) -> dict:
    """Run the chosen rules for one saved vendor and return one row per rule."""
    settings = settings or load_settings()
    if vendor not in allowed_vendors():
        raise LiveRequestError("That vendor is not available for a live test.")
    if not rule_ids or len(set(rule_ids)) != len(rule_ids):
        raise LiveRequestError("Choose at least one rule, each once.")
    if len(rule_ids) > max_rules():
        raise LiveRequestError(f"Choose at most {max_rules()} rules.")

    loaded, passages = load_passages(vendor)
    book = rules_for_vendor(vendor, loaded["meta"], settings, _rulebook(settings))
    by_id = {r["id"]: r for r in book["rules"]}
    unknown = [r for r in rule_ids if r not in by_id]
    if unknown:
        raise LiveRequestError("One of those rules is not in this vendor's rulebook.")

    rules = [by_id[r] for r in rule_ids]
    profile = book["buyer_profile"] if book["vertical"] else None
    retrieval = (book.get("evaluation") or {}).get("retrieval")  # v0.5: one search per evidence piece
    retriever = Retriever(passages)
    budget = float(os.environ.get("LIVE_BUDGET_SECONDS", "50")) if budget is None else budget

    def keyed_round(*args):
        # Each worker thread sets this request's keys itself (threads don't inherit them).
        with request_keys(keys):
            return round_fn(*args)

    started = time.monotonic()
    pool = futures.ThreadPoolExecutor(max_workers=len(rules))
    jobs = {pool.submit(keyed_round, n, rule, retriever, loaded, settings, profile, retrieval): rule
            for n, rule in enumerate(rules, start=1)}
    done, pending = futures.wait(jobs, timeout=budget)
    pool.shutdown(wait=False, cancel_futures=True)  # a stuck model call must not hold the response

    run_like = {"rulebook": {"path": book["path"]}, "vendor_folder": vendor, "vertical": book["vertical"], "rules": rules,
                "evaluation": book.get("evaluation")}
    parts = parts_for_run(run_like)
    book_file, vendor_json = _rulebook_file(run_like), _vendor_json(run_like)
    labels = labels_for(book_file)

    rows, rounds = [], {}
    for job, rule in jobs.items():
        if job in pending:
            rows.append(_row(rule, None, None, {}, None, labels, "timeout", "Ran out of time. Try again or choose fewer rules."))
            continue
        try:
            round_ = job.result()
        except Exception as exc:  # a failed model call: report it, log the detail, never a verdict
            print(f"[live] {vendor}/{rule['id']} failed: {redact(str(exc), keys)}", file=sys.stderr, flush=True)
            rows.append(_row(rule, None, None, {}, None, labels, "error", "The model call failed. Try again."))
            continue
        rounds[rule["id"]] = round_
        gaps = round_gaps(round_, parts.get(rule["id"], []), passages)
        uncollected = uncollected_pages(rule, vendor_json, book_file.get("context_only") or [])
        rows.append(_row(rule, round_, rule_met(round_), gaps, uncollected, labels, "done", None))

    if book.get("evaluation") and rounds:
        # v0.5: the same status rules as the saved v0.5 runs (src/evaluate.py). No verdict: a live test covers some rules.
        judged = {x["rule_id"]: x for x in evaluate({**run_like, "rounds": list(rounds.values()),
                                                     "rules": [r for r in rules if r["id"] in rounds]})["rows"]}
        for row in rows:
            x = judged.get(row["rule_id"])
            if x and x["status"] and row["state"] == "done":
                row.update(status=x["status"], status_label=labels.get(x["status"]), met=x["status"] == "met",
                           review_flag=x["flag"], status_rule="v0.5")

    calls = [c for r in rounds.values() for role in ("seller", "buyer") if r.get(role) for c in r[role]["calls"]]
    model_of = lambda role: next((c["model"] for r in rounds.values() for c in ((r.get(role) or {}).get("calls") or [])
                                  if c.get("model")), None)
    return {
        "label": LABEL,
        "vendor": loaded["meta"]["name"],
        "vendor_folder": vendor,
        "ran_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "rulebook": {"path": book["path"], "version": book["version"]},
        "rules_run": len(rules),
        "rules_in_rulebook": len(book["rules"]),
        "rules": rows,
        "models": {"seller": model_of("seller"), "buyer": model_of("buyer")},
        "totals": {"calls": len(calls), "input_tokens": sum(c["input_tokens"] or 0 for c in calls),
                   "output_tokens": sum(c["output_tokens"] or 0 for c in calls),
                   "wall_seconds": round(time.monotonic() - started, 2)},
    }


def redact(text: str, keys: dict | None) -> str:
    """Remove any pasted key from text that is about to be logged."""
    for name, value in (keys or {}).items():
        if value and name.endswith("_KEY") and len(value) >= 8:
            text = text.replace(value, "[key]")
    return text


def _check_message(error: str) -> str:
    """A short, safe reason for a failed key check. Never the provider's own text."""
    if "_MODEL is not set" in error:
        return "No model name entered."
    if "is not set" in error:
        return "No key entered."
    if "HTTP 401" in error or "HTTP 403" in error:
        return "The provider rejected this key."
    if "HTTP 404" in error or "model" in error.lower() and "HTTP 400" in error:
        return "The provider does not recognise this model name."
    if "HTTP 429" in error:
        return "The provider says this key is out of quota or rate limited."
    if "could not be reached" in error:
        return "The provider could not be reached."
    return "The check failed."


def check_keys(keys: dict | None) -> dict:
    """One tiny request to each provider, to confirm the pasted keys and model names work before the demo."""
    settings = load_settings()
    out = {}
    for name, role, provider in (("anthropic", "seller", "anthropic_api"), ("openai", "buyer", "openai_api")):
        started = time.monotonic()
        try:
            with request_keys(keys):
                result = call_llm(provider, settings[role].get("model"), "You are a terse test assistant.",
                                  [{"role": "user", "content": "Reply with exactly: ok"}], timeout=20)
            out[name] = {"ok": True, "model": result.model, "seconds": result.seconds,
                         "reply_ok": "ok" in (result.text or "").lower()}
        except Exception as exc:
            print(f"[live] key check ({name}) failed: {redact(str(exc), keys)}", file=sys.stderr, flush=True)
            out[name] = {"ok": False, "error": _check_message(str(exc)),
                         "seconds": round(time.monotonic() - started, 2)}
    return out
