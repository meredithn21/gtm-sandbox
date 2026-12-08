"""Coverage, the round the buyer gave up, and the density score. Plain arithmetic only.

No number here is reported by a model about itself. Everything is counted from
the buyer's verdicts and the quote checker's results in the run file.

A rule is "met" only if the buyer said "pass" AND at least one quote was verified.
Coverage is met rules over all rules, with the Required group (knockout and required
tiers, flagged must_have) and the Preferred group reported separately.

Decision (rulebook v0.3 tiers, Section 2):
  rejected               the run is incomplete, or a knockout rule's Knockout piece is not Met.
                         The buyer gives up at the first such knockout.
  shortlisted_with_gaps  every Knockout piece is Met, but a knockout or required rule is not
                         fully met (a knockout missing only its other pieces is Partial, a gap).
  shortlisted            every knockout and required rule is met.
The Knockout piece is Met when the rule is met, or when the buyer said pass or partial, the
evidence isn't gated, and a verified quote contains one of the piece's knockout keywords
(the rule's knockout_keywords, else its knockout part's keywords). Rules with no knockout_part,
and runs saved without rules or tiers (baseline v0.1), use the whole rule as before, so their
decisions are exactly what they were.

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


def knockout_piece_met(round_: dict, rule: dict | None) -> bool:
    """Whether a knockout rule's Knockout piece is Met (rulebook Section 2). Without a knockout_part
    on the rule, the whole rule decides, as before."""
    from src.report import _has_keyword

    if rule_met(round_):
        return True
    part_id = (rule or {}).get("knockout_part")
    if not part_id:
        return False
    if round_.get("verdict") not in ("pass", "partial") or round_.get("gated"):
        return False  # rulebook: a Gated knockout that isn't met counts its Knockout piece as not Met
    part = next((p for p in rule.get("parts") or [] if p["id"] == part_id), {})
    keywords = rule.get("knockout_keywords") or part.get("keywords") or []
    quotes = [q["text"] for q in (round_.get("quote_check") or {}).get("quotes", []) if q.get("verified")]
    return any(_has_keyword(q, k) for q in quotes for k in keywords)


def _coverage(rounds: list[dict], met_of=rule_met) -> dict:
    met = sum(met_of(r) for r in rounds)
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
    from src.evaluate import evaluate, uses_v05

    if uses_v05(run):
        return _score_v05(run, evaluate(run), pages)
    rounds = run["rounds"]
    rules = {r["id"]: r for r in run.get("rules") or [] if isinstance(r, dict) and r.get("id")}
    must = [r for r in rounds if r["must_have"]]
    nice = [r for r in rounds if not r["must_have"]]
    knockouts = [r for r in rounds if is_knockout(r)]
    piece = {r["rule_id"]: knockout_piece_met(r, rules.get(r["rule_id"])) for r in knockouts}
    complete = all(r.get("verdict") is not None for r in rounds)
    gave_up_round = next((r["round"] for r in knockouts if not piece[r["rule_id"]]), None)
    gaps = [r["rule_id"] for r in must if not rule_met(r) and (not is_knockout(r) or piece[r["rule_id"]])]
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
             "knockout": is_knockout(r), "verdict": r.get("verdict"), "met": rule_met(r),
             "knockout_piece_met": piece.get(r["rule_id"])}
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


def _score_v05(run: dict, ev: dict, pages: dict[str, str] | None) -> dict:
    """Rulebook v0.5 (src/evaluate.py): Met, the Knockout test and the verdict follow the rulebook's
    evaluation block. The same fields as score_run, plus the v0.5 scores and decided_by."""
    rounds = run["rounds"]
    row = {r["rule_id"]: r for r in ev["rows"]}
    met_of = lambda r: row[r["rule_id"]]["status"] == "met"
    must = [r for r in rounds if r["must_have"]]
    knockouts = [r for r in rounds if is_knockout(r)]
    decided = next((r for r in rounds if r["rule_id"] == ev["decided_by"]), None)
    checks = [r["quote_check"] for r in rounds if r.get("quote_check")]
    return {
        "rule_coverage": _coverage(rounds, met_of),
        "must_have_coverage": _coverage(must, met_of),
        "nice_to_have_coverage": _coverage([r for r in rounds if not r["must_have"]], met_of),
        "knockout_coverage": _coverage(knockouts, met_of),
        "rules": [
            {"round": r["round"], "rule_id": r["rule_id"], "must_have": r["must_have"],
             "knockout": is_knockout(r), "verdict": r.get("verdict"), "met": met_of(r),
             "knockout_piece_met": row[r["rule_id"]]["knockout_cleared"],
             "status": row[r["rule_id"]]["status"], "flag": row[r["rule_id"]]["flag"],
             "stale_parts": row[r["rule_id"]]["stale_parts"]}
            for r in rounds
        ],
        "verdict_counts": {
            **{v: sum(r.get("verdict") == v for r in rounds) for v in ("pass", "partial", "fail", "unverified")},
            "no_verdict": sum(r.get("verdict") is None for r in rounds),
        },
        "gave_up_round": decided["round"] if decided and ev["verdict"] == "does_not_pass" else None,
        "gaps": [r["rule_id"] for r in must if not met_of(r) and row[r["rule_id"]]["knockout_cleared"] is not False],
        "decision": ev["decision"],
        "complete": all(r.get("verdict") is not None for r in rounds),
        "review_items": sum(c["status"] in ("unsupported", "partially_supported") for c in checks),
        "density": density_score(pages),
        "rulebook_verdict": ev["verdict"],
        "decided_by": ev["decided_by"],
        "required_score": ev["required_score"],
        "preferred_score": ev["preferred_score"],
        "knockouts_cleared": ev["knockouts_cleared"],
        "passes_threshold": ev["passes_threshold"],
        "review_flags": [r for r in ev["rows"] if r["flag"]],
        "retrieval_gaps": {r["rule_id"]: r["retrieval_gaps"] for r in ev["rows"] if r["retrieval_gaps"]},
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
