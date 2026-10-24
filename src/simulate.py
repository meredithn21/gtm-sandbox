"""The round loop: buyer asks, seller answers from retrieved passages, buyer judges.

One round per rule, up to max_rounds. Every rule runs even after a must-have fails;
the first round where a must-have did not pass is the round the buyer gave up.
"partial" counts as not passing, so the gave-up round agrees with the decision rule
(shortlist only if every must-have passes). The guide names only fail and unverified.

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

ROOT = Path(__file__).resolve().parent.parent
GAVE_UP_VERDICTS = {"fail", "unverified", "partial"}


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
        buyer = None
        if seller["reply"] is not None:
            buyer = run_agent(settings["buyer"], BUYER_SYSTEM, buyer_prompt(rule, seller["reply"]),
                              parse_buyer, rule["id"], temperature)
        rounds.append({
            "round": number,
            "rule_id": rule["id"],
            "must_have": rule["must_have"],
            "question": rule["question"],
            "passages": [{"id": p.id, "source": p.source, "text": p.text} for p in found],
            "seller": seller,
            "buyer": buyer,
            "verdict": buyer["reply"]["verdict"] if buyer and buyer["reply"] else None,
        })

    gave_up_round = next(
        (r["round"] for r in rounds if r["must_have"] and r["verdict"] in GAVE_UP_VERDICTS), None
    )
    complete = all(r["verdict"] is not None for r in rounds)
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
        # Preliminary: from buyer verdicts only. The decision rule also needs verified
        # quotes, which arrive with verify.py (step 9).
        "preliminary_decision": "rejected" if gave_up_round or not complete else "shortlisted",
        "quote_checks": None,  # step 9: verify.py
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
        seller = r["seller"]["reply"]
        quotes = len(seller["quotes"]) if seller else 0
        reason = r["buyer"]["reply"]["reason"] if r["buyer"] and r["buyer"]["reply"] else (
            (r["buyer"] or r["seller"])["error"])
        print(f"  {r['round']}. {r['rule_id']:17} {must}  {verdict:10}  {quotes} quote(s)  {reason}")
    t = run["totals"]
    print(f"\nGave up at round: {run['gave_up_round'] or '-'}   "
          f"Preliminary decision: {run['preliminary_decision']}   Complete: {run['complete']}")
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
