"""The round loop: buyer asks, seller answers from retrieved passages, buyer judges.

One round per rule, up to max_rounds. Every rule runs even after a knockout fails.
The decision rule and the gave-up round are computed in code by score.py, not by a model.
Which rulebook and which rules a vendor gets is decided in src/rulebook.py: a vendor with a
"vertical" in vendor.json gets the regulated rulebook (up to 15 rules); others get the
baseline v0.1 rulebook. --rulebook overrides it (for example, to run baseline B0 on any vendor).

Usage:  python -m src.simulate asana [--settings config/settings.yaml] [--rulebook config/rulebooks/baseline_v0.1.yaml]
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
from src.report import build_steps
from src.retrieve import Retriever
from src.rulebook import rules_for_vendor
from src.score import score_run
from src.verify import check_reply

ROOT = Path(__file__).resolve().parent.parent


def search(rule: dict, retriever: Retriever, settings: dict, retrieval: dict | None = None) -> list:
    """The passages the seller is given for one rule.

    Default (rulebook v0.4 and earlier): one search per rule, top_k passages. Rulebook v0.5 with
    evaluation.retrieval.mode per_piece: one search per checklist piece (its name and keywords),
    top_k_per_piece each, taken in turn and without repeats up to max_passages_per_rule. Rules
    with no pieces search once, as before.
    """
    query = f"{rule['question']} {rule['evidence']}"
    if not retrieval or retrieval.get("mode") != "per_piece" or not rule.get("parts"):
        return retriever.top(query, settings["top_k"])
    k = retrieval.get("top_k_per_piece", settings["top_k"])
    cap = retrieval.get("max_passages_per_rule", 9)
    lists = [retriever.top(f"{p['name']} {' '.join(p['keywords'])}", k) for p in rule["parts"]]
    found, seen = [], set()
    for rank in range(k):
        for hits in lists:
            if rank < len(hits) and hits[rank].id not in seen and len(found) < cap:
                seen.add(hits[rank].id)
                found.append(hits[rank])
    return found


def run_round(number: int, rule: dict, retriever: Retriever, loaded: dict, settings: dict,
              profile: str | None, retrieval: dict | None = None) -> dict:
    """One rule: search, seller answers, code checks the quotes, buyer judges.

    simulate() and the live demo (src/live.py) both call this, so a live test runs exactly the
    same steps as a saved run.
    """
    temperature = settings["temperature"]
    # The search uses the question plus the rule's evidence standard (or, on v0.5, each piece);
    # see docs/limitations.md.
    found = search(rule, retriever, settings, retrieval)
    seller = run_agent(settings["seller"], SELLER_SYSTEM, seller_prompt(rule, found),
                       parse_seller, rule["id"], temperature)
    buyer = quote_check = None
    if seller["reply"] is not None:
        # The buyer judges the seller's reply as given; the quote check runs separately
        # in code, so we can see when the buyer alone would have been fooled.
        quote_check = check_reply(seller["reply"], loaded["pages"])
        buyer = run_agent(settings["buyer"], BUYER_SYSTEM, buyer_prompt(rule, seller["reply"], profile),
                          parse_buyer, rule["id"], temperature)
    verdict = buyer["reply"]["verdict"] if buyer and buyer["reply"] else None
    return {
        "round": number,
        "rule_id": rule["id"],
        "must_have": rule["must_have"],
        "knockout": rule["knockout"],
        "tier": rule["tier"],
        "question": rule["question"],
        "passages": [{"id": p.id, "source": p.source, "text": p.text} for p in found],
        # Which saved pages were searched and which the seller's passages came from.
        "retrieval": {"pages_searched": sorted(loaded["pages"]),
                      "surfaced_pages": sorted({p.source for p in found})},
        "seller": seller,
        "quote_check": quote_check,
        "buyer": buyer,
        "verdict": verdict,
        "buyer_pass_overruled": verdict == "pass" and quote_check["verified_count"] == 0,
        "gated": bool(buyer and buyer["reply"] and buyer["reply"].get("gated")),
    }


def simulate(vendor: str, settings_path: Path, rulebook: Path | str | None = None) -> dict:
    settings = yaml.safe_load(settings_path.read_text())
    loaded, passages = load_passages(vendor)
    book = rules_for_vendor(vendor, loaded["meta"], settings, rulebook)
    rules = book["rules"]
    profile = book["buyer_profile"] if book["vertical"] else None
    retriever = Retriever(passages)
    retrieval = (book["evaluation"] or {}).get("retrieval")

    started = time.monotonic()
    rounds = []
    for number, rule in enumerate(rules, start=1):
        print(f"  round {number}: {rule['id']} ...", flush=True)
        rounds.append(run_round(number, rule, retriever, loaded, settings, profile, retrieval))

    scores = score_run({"rounds": rounds, "rules": rules, "evaluation": book["evaluation"],
                        "vendor_folder": vendor}, loaded["pages"])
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
        "rulebook": {"path": book["path"], "version": book["version"]},
        "evaluation": book["evaluation"],
        "vertical": book["vertical"],
        "not_applicable": book["not_applicable"],
        "tier_overrides": book["tier_overrides"],
        "rules": rules,
        "rounds": rounds,
        "complete": scores["complete"],
        "gave_up_round": scores["gave_up_round"],
        "decision": scores["decision"],
        "quote_checks": {
            "quotes": sum(len(c["quotes"]) for c in checks),
            "verified": sum(c["verified_count"] for c in checks),
            "unsupported_replies": [c["rule_id"] for c in checks if c["status"] == "unsupported"],
            "partially_supported_replies": [c["rule_id"] for c in checks if c["status"] == "partially_supported"],
            "buyer_passes_overruled": [r["rule_id"] for r in rounds if r["buyer_pass_overruled"]],
        },
        "scores": scores,
        "improvements": build_steps({"rules": rules, "rounds": rounds, "vendor_folder": vendor}, passages=passages),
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
    print(f"Rulebook: {run['rulebook']['path']} (v{run['rulebook']['version']})"
          + (f", vertical {run['vertical']}" if run["vertical"] else ""))
    print(f"Seller: {run['settings']['seller']['provider']}   Buyer: {run['settings']['buyer']['provider']}\n")
    for r in run["rounds"]:
        must = f"{r['tier']:9}"
        verdict = r["verdict"] or "ERROR"
        check = r["quote_check"]
        quotes = f"{check['verified_count']}/{len(check['quotes'])} verified" if check else "no reply"
        flag = "  OVERRULED: pass without a verified quote" if r["buyer_pass_overruled"] else ""
        reason = r["buyer"]["reply"]["reason"] if r["buyer"] and r["buyer"]["reply"] else (
            (r["buyer"] or r["seller"])["error"])
        gated = "  (gated)" if r.get("gated") else ""
        print(f"  {r['round']:2}. {r['rule_id']:32} {must}  {verdict:10}  {quotes:12}  {reason}{flag}{gated}")
    t, q = run["totals"], run["quote_checks"]
    print(f"\nQuotes verified: {q['verified']}/{q['quotes']}   "
          f"Unsupported replies: {', '.join(q['unsupported_replies']) or 'none'}")
    s = run["scores"]
    print(f"Rule coverage: {s['rule_coverage']['met']}/{s['rule_coverage']['total']}   "
          f"Required (incl. knockouts): {s['must_have_coverage']['met']}/{s['must_have_coverage']['total']}   "
          f"Knockouts: {s['knockout_coverage']['met']}/{s['knockout_coverage']['total']}")
    print(f"Gave up at round: {run['gave_up_round'] or '-'}   "
          f"Decision: {run['decision']}   Complete: {run['complete']}")
    print(f"{t['calls']} model calls, {t['input_tokens']:,} tokens in / {t['output_tokens']:,} out, "
          f"{t['wall_seconds']} s")
    print(f"Saved to {path.relative_to(ROOT)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Run one buyer-seller simulation for one vendor.")
    parser.add_argument("vendor", help="folder name under data/vendors, e.g. asana")
    parser.add_argument("--settings", default=str(ROOT / "config" / "settings.yaml"))
    parser.add_argument("--rulebook", help="rulebook path (default: picked from vendor.json)")
    args = parser.parse_args()

    print(f"Simulating {args.vendor} ...")
    run = simulate(args.vendor, Path(args.settings).resolve(), args.rulebook)
    print_summary(run, save_run(run))


def save_run(run: dict, runs_dir: Path = ROOT / "runs") -> Path:
    path = runs_dir / f"{run['run_id']}.json"
    path.write_text(json.dumps(run, indent=2, ensure_ascii=False))
    return path


if __name__ == "__main__":
    main()
