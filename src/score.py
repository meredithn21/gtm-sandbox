"""Coverage, the round the buyer gave up, and the density score. Plain arithmetic only.

No number here is reported by a model about itself. Everything is counted from
the buyer's verdicts and the quote checker's results in the run file.

A rule is "met" only if the buyer said "pass" AND at least one quote was verified.
Coverage is met rules over all rules, with the Required group (knockout and required
tiers, flagged must_have) and the Preferred group reported separately.

Decision (rulebook v0.3 tiers):
  rejected               the run is incomplete, or a knockout rule is not met ("partial" counts
                         as not met). The buyer gives up at the first knockout not met.
  shortlisted_with_gaps  every knockout is met, but a required rule is not.
  shortlisted            every knockout and required rule is met.
Rounds saved without a tier (baseline v0.1 runs) treat every must-have as a knockout,
so their decisions are exactly what they were before tiers existed.

Usage (score a saved run):  python -m src.score runs/<run_id>.json
"""

from __future__ import annotations

import json
import sys


def rule_met(round_: dict) -> bool:
    check = round_.get("quote_check")
    return round_.get("verdict") == "pass" and check is not None and check["verified_count"] > 0


def is_knockout(round_: dict) -> bool:
    return bool(round_.get("knockout", round_.get("must_have")))


def _coverage(rounds: list[dict]) -> dict:
    met = sum(rule_met(r) for r in rounds)
    total = len(rounds)
    return {"met": met, "total": total, "share": round(met / total, 3) if total else None}


def density_score(pages: dict[str, str] | None = None) -> dict:
    """Slot for the information-density score.

    Not defined yet: Interviewer 2 agrees the definition first, then it is coded here.
    The guide suggests counting specific things (named standards, numbers with units,
    specific features) per 100 words. It is a heuristic we define, not a measured fact.
    The dashboard expects "value" and the low-specificity sentences to highlight.
    """
    return {
        "defined": False,
        "definition": None,
        "value": None,
        "low_specificity_sentences": [],
    }


def score_run(run: dict, pages: dict[str, str] | None = None) -> dict:
    rounds = run["rounds"]
    must = [r for r in rounds if r["must_have"]]
    nice = [r for r in rounds if not r["must_have"]]
    knockouts = [r for r in rounds if is_knockout(r)]
    complete = all(r.get("verdict") is not None for r in rounds)
    gave_up_round = next((r["round"] for r in knockouts if not rule_met(r)), None)
    gaps = [r["rule_id"] for r in must if not is_knockout(r) and not rule_met(r)]
    if not complete or gave_up_round is not None:
        decision = "rejected"
    elif gaps:
        decision = "shortlisted_with_gaps"
    else:
        decision = "shortlisted"
    checks = [r["quote_check"] for r in rounds if r.get("quote_check")]

    return {
        "rule_coverage": _coverage(rounds),
        "must_have_coverage": _coverage(must),
        "nice_to_have_coverage": _coverage(nice),
        "knockout_coverage": _coverage(knockouts),
        "rules": [
            {"round": r["round"], "rule_id": r["rule_id"], "must_have": r["must_have"],
             "knockout": is_knockout(r), "verdict": r.get("verdict"), "met": rule_met(r)}
            for r in rounds
        ],
        "verdict_counts": {
            **{v: sum(r.get("verdict") == v for r in rounds) for v in ("pass", "partial", "fail", "unverified")},
            "no_verdict": sum(r.get("verdict") is None for r in rounds),
        },
        "gave_up_round": gave_up_round,
        "gaps": gaps,
        "decision": decision,
        "complete": complete,
        # Items a person should look at: replies whose quotes didn't all verify.
        # Improvement steps are added to this count in report.py and run_tests.py.
        "review_items": sum(c["status"] in ("unsupported", "partially_supported") for c in checks),
        "density": density_score(pages),
    }


def main() -> None:
    from src.ingest import load_vendor
    from src.verify import check_reply

    run = json.loads(open(sys.argv[1]).read())
    pages = load_vendor(run["vendor_folder"])["pages"]
    for r in run["rounds"]:
        # Runs saved before the quote checker existed have no per-round check.
        if "quote_check" not in r and r["seller"]["reply"] is not None:
            r["quote_check"] = check_reply(r["seller"]["reply"], pages)

    s = score_run(run, pages)
    fmt = lambda c: f"{c['met']}/{c['total']}" + (f" ({c['share']:.0%})" if c["share"] is not None else "")
    print(f"{run['run_id']}  ({run['vendor']})\n")
    for rule in s["rules"]:
        kind = "knockout " if rule["knockout"] else ("required " if rule["must_have"] else "preferred")
        print(f"  {rule['round']:2}. {rule['rule_id']:32} {kind}  {str(rule['verdict']):10}  {'met' if rule['met'] else 'not met'}")
    print(f"\nRule coverage:     {fmt(s['rule_coverage'])}")
    print(f"  Required group:  {fmt(s['must_have_coverage'])}")
    print(f"  Knockouts:       {fmt(s['knockout_coverage'])}")
    print(f"  Preferred:       {fmt(s['nice_to_have_coverage'])}")
    print(f"Gave up at round:  {s['gave_up_round'] or '-'}")
    print(f"Decision:          {s['decision']}")
    print(f"Review items:      {s['review_items']}")
    print(f"Density:           {'not defined yet' if not s['density']['defined'] else s['density']['value']}")


if __name__ == "__main__":
    main()
