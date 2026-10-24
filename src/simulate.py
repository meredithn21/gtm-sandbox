"""The round loop: buyer asks, seller answers from retrieved passages, buyer judges.

One round per rule, up to max_rounds. Every rule runs even after a must-have fails.

Decision rule, in code and not left to the model: a must-have is met only if the buyer
says "pass" AND the quote checker verified at least one of the seller's quotes. The
buyer shortlists only if every must-have is met; the first round where a must-have
is not met is the round the buyer gave up. "partial" counts as not met, so the
gave-up round agrees with the shortlist rule (the guide names only fail and unverified).

Usage:  python -m src.simulate asana [--settings config/settings.yaml]
"""

from __future__ import annotations

import argparse
import json
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

import yaml

from src.agents import BUYER_SYSTEM, SELLER_SYSTEM, buyer_prompt, parse_buyer, parse_seller, run_agent, seller_prompt
from src.ingest import load_passages
from src.retrieve import Retriever
from src.verify import check_reply

ROOT = Path(__file__).resolve().parent.parent


def must_have_met(round_: dict) -> bool:
    check = round_["quote_check"]
    return round_["verdict"] == "pass" and check is not None and check["verified_count"] > 0


def simulate(vendor: str, settings_path: Path) -> dict:
    settings = yaml.safe_load(settings_path.read_text())
    manifest = yaml.safe_load((ROOT / "config" / "buyer_manifest.yaml").read_text())
    rules = manifest["rules"][: settings["max_rounds"]]
    loaded, passages = load_passages(vendor)
    retriever = Retriever(passages)
    temperature = settings["temperature"]

    started = time.monotonic()
    rounds = []
    for number, rule in enumerate(rules, start=1):
        print(f"  round {number}: {rule['id']} ...", flush=True)
        # The search uses the question plus the rule's evidence standard; see docs/limitations.md.
        found = retriever.top(f"{rule['question']} {rule['evidence']}", settings["top_k"])
        seller = run_agent(settings["seller"], SELLER_SYSTEM, seller_prompt(rule, found),
                           parse_seller, rule["id"], temperature)
        buyer = quote_check = None
        if seller["reply"] is not None:
            # The buyer judges the seller's reply as given; the quote check runs separately
            # in code, so we can see when the buyer alone would have been fooled.
            quote_check = check_reply(seller["reply"], loaded["pages"])
            buyer = run_agent(settings["buyer"], BUYER_SYSTEM, buyer_prompt(rule, seller["reply"]),
                              parse_buyer, rule["id"], temperature)
        verdict = buyer["reply"]["verdict"] if buyer and buyer["reply"] else None
        rounds.append({
            "round": number,
            "rule_id": rule["id"],
            "must_have": rule["must_have"],
            "question": rule["question"],
            "passages": [{"id": p.id, "source": p.source, "text": p.text} for p in found],
            "seller": seller,
            "quote_check": quote_check,
            "buyer": buyer,
            "verdict": verdict,
            "buyer_pass_overruled": verdict == "pass" and quote_check["verified_count"] == 0,
        })

    complete = all(r["verdict"] is not None for r in rounds)
    gave_up_round = next((r["round"] for r in rounds if r["must_have"] and not must_have_met(r)), None)
    checks = [r["quote_check"] for r in rounds if r["quote_check"]]
    calls = [c for r in rounds for agent in (r["seller"], r["buyer"]) if agent for c in agent["calls"]]

    stamp = datetime.now(timezone.utc)
    return {
        "run_id": f"{stamp:%Y%m%dT%H%M%SZ}_{vendor}_{uuid.uuid4().hex[:6]}",
        "timestamp": stamp.isoformat(timespec="seconds"),
        "vendor": loaded["meta"]["name"],
        "vendor_folder": vendor,
        "synthetic": loaded["meta"]["synthetic"],
        "settings_file": str(settings_path.relative_to(ROOT)),
        "settings": settings,
        "rules": rules,
        "rounds": rounds,
        "complete": complete,
        "gave_up_round": gave_up_round,
        "decision": "shortlisted" if complete and gave_up_round is None else "rejected",
        "quote_checks": {
            "quotes": sum(len(c["quotes"]) for c in checks),
            "verified": sum(c["verified_count"] for c in checks),
            "unsupported_replies": [c["rule_id"] for c in checks if c["status"] == "unsupported"],
            "partially_supported_replies": [c["rule_id"] for c in checks if c["status"] == "partially_supported"],
            "buyer_passes_overruled": [r["rule_id"] for r in rounds if r["buyer_pass_overruled"]],
        },
        "scores": None,        # step 10: score.py
        "fixes": [],           # step 12: report.py, each with a review status
        "totals": {
            "calls": len(calls),
            "input_tokens": sum(c["input_tokens"] or 0 for c in calls),
            "output_tokens": sum(c["output_tokens"] or 0 for c in calls),
            "model_seconds": round(sum(c["seconds"] for c in calls), 2),
            "wall_seconds": round(time.monotonic() - started, 2),
        },
    }


def print_summary(run: dict, path: Path) -> None:
    print(f"\nRun {run['run_id']}  ({run['vendor']}, synthetic: {run['synthetic']})")
    print(f"Seller: {run['settings']['seller']['provider']}   Buyer: {run['settings']['buyer']['provider']}\n")
    for r in run["rounds"]:
        must = "must-have" if r["must_have"] else "nice     "
        verdict = r["verdict"] or "ERROR"
        check = r["quote_check"]
        quotes = f"{check['verified_count']}/{len(check['quotes'])} verified" if check else "no reply"
        flag = "  OVERRULED: pass without a verified quote" if r["buyer_pass_overruled"] else ""
        reason = r["buyer"]["reply"]["reason"] if r["buyer"] and r["buyer"]["reply"] else (
            (r["buyer"] or r["seller"])["error"])
        print(f"  {r['round']}. {r['rule_id']:17} {must}  {verdict:10}  {quotes:12}  {reason}{flag}")
    t, q = run["totals"], run["quote_checks"]
    print(f"\nQuotes verified: {q['verified']}/{q['quotes']}   "
          f"Unsupported replies: {', '.join(q['unsupported_replies']) or 'none'}")
    print(f"Gave up at round: {run['gave_up_round'] or '-'}   "
          f"Decision: {run['decision']}   Complete: {run['complete']}")
    print(f"{t['calls']} model calls, {t['input_tokens']:,} tokens in / {t['output_tokens']:,} out, "
          f"{t['wall_seconds']} s")
    print(f"Saved to {path.relative_to(ROOT)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Run one buyer-seller simulation for one vendor.")
    parser.add_argument("vendor", help="folder name under data/vendors, e.g. asana")
    parser.add_argument("--settings", default=str(ROOT / "config" / "settings.yaml"))
    args = parser.parse_args()

    print(f"Simulating {args.vendor} ...")
    run = simulate(args.vendor, Path(args.settings).resolve())
    path = ROOT / "runs" / f"{run['run_id']}.json"
    path.write_text(json.dumps(run, indent=2, ensure_ascii=False))
    print_summary(run, path)


if __name__ == "__main__":
    main()
