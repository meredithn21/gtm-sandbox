"""Rulebook v0.5 evaluation: status per rule, Knockouts cleared, scores and the verdict. No model calls.

Used only for runs whose rulebook has an "evaluation" block (regulated_v0.5.yaml); runs on v0.4 and
earlier are scored by score.py exactly as before. Ported from tools/v05_reference.py (Chris Clarke's
reference) and the rulebook's evaluation block:

  piece     evidenced when a verified quote for the rule contains one of the piece's keywords
  met       buyer rates pass or partial, every core piece evidenced, at least min_pieces evidenced
            (rules with no pieces: buyer pass and a verified quote)
  partial   some piece evidenced but not Met; buyer fail with the bar reached is Partial, flagged
            review_buyer_fail; buyer pass without a core piece is flagged review_buyer_pass
  not_met   no piece evidenced
  stale     a stated audit period, PCI validation, SOC 1 period or HITRUST date that ended more than
            12 months before capture does not count, and caps the rule at Partial
  knockout  cleared when one verified quote matches every keyword group of a knockout_match
            combination (rules without knockout_match: the knockout part's keywords, as in v0.4)
  score     (Met + 0.5 Partial + 0.5 Gated) / scored rules; Not retrieved, Not collected and Not
            applicable are left out
  verdict   pending_review: a Knockout Not collected, Not retrieved or flagged for review
            does_not_pass:  a Knockout not cleared (first in run order)
            passes:         every Knockout cleared and Met, no Required rule Not met or Not found,
                            required_score at least the threshold
            passes_with_gaps: otherwise
The agents' verdicts and quotes are never changed; this only reads them.
"""

from __future__ import annotations

import re
from datetime import date

STALE_PARTS = {"audit_period", "pci_date", "soc1_named", "hitrust_date"}
UNSCORED = ("not_retrieved", "not_collected", "not_applicable")
WEIGHT = {"met": 1.0, "partial": 0.5, "gated": 0.5}
# The verdict in the decision words the dashboard already reads.
DECISION = {"passes": "shortlisted", "passes_with_gaps": "shortlisted_with_gaps",
            "does_not_pass": "rejected", "pending_review": "pending_review"}
MONTHS = {m: i for i, m in enumerate(
    "january february march april may june july august september october november december".split(), 1)}
DATE = re.compile(r"\b(?:(" + "|".join(MONTHS) + r")\s+(?:\d{1,2},\s*)?)?((?:19|20)\d\d)\b", re.I)


def uses_v05(run: dict) -> bool:
    return bool(run.get("evaluation"))


def _kw(text: str, keyword: str) -> bool:
    from src.report import _has_keyword

    return _has_keyword(text, keyword)


def _latest_date(text: str) -> date | None:
    """The latest month (or year) stated in a quote, as the last day it covers."""
    found = []
    for month, year in DATE.findall(text):
        m = MONTHS[month.lower()] if month else 12
        found.append(date(int(year), m, 28 if m == 2 else 30 if m in (4, 6, 9, 11) else 31))
    return max(found) if found else None


def stale_parts(rule: dict, quotes: list[str], captured: date | None) -> set[str]:
    """Time-bound pieces whose quotes state only dates more than 12 months before capture."""
    if not captured:
        return set()
    cutoff = captured.replace(year=captured.year - 1)
    stale = set()
    for part in rule.get("parts") or []:
        if part["id"] not in STALE_PARTS:
            continue
        dates = [d for q in quotes if any(_kw(q, k) for k in part["keywords"]) for d in [_latest_date(q)] if d]
        if dates and max(dates) < cutoff:
            stale.add(part["id"])
    return stale


def evidenced(rule: dict, quotes: list[str], stale: set[str] = frozenset()) -> set[str]:
    return {p["id"] for p in rule.get("parts") or []
            if p["id"] not in stale and any(_kw(q, k) for q in quotes for k in p["keywords"])}


def knockout_cleared(rule: dict, quotes: list[str]) -> bool:
    match = rule.get("knockout_match")
    if match:
        return any(all(any(_kw(q, k) for k in group) for group in combo)
                   for combo in match["any_of"] for q in quotes)
    part = next((p for p in rule.get("parts") or [] if p["id"] == rule.get("knockout_part")), None)
    keywords = rule.get("knockout_keywords") or (part or {}).get("keywords") or []
    return any(_kw(q, k) for q in quotes for k in keywords)


def judged_status(rule: dict, buyer: str, quotes: list[str], stale: set[str] = frozenset()) -> tuple[str, str | None]:
    """Met, Partial or Not met from the buyer's rating and the verified quotes, with a review flag."""
    standard = rule.get("met_standard") or {"basis": "buyer_rating"}
    if "basis" in standard or not rule.get("parts"):
        if buyer == "pass" and quotes:
            return "met", None
        return ("partial", None) if quotes else ("not_met", None)
    found = evidenced(rule, quotes, stale)
    reached = (set(standard.get("core") or []) <= found and len(found) >= standard.get("min_pieces", 1)
               and not (stale & {p["id"] for p in rule["parts"]}))
    if reached and buyer in ("pass", "partial"):
        return "met", None
    if reached:
        return "partial", "review_buyer_fail"
    if found:
        return "partial", "review_buyer_pass" if buyer == "pass" else None
    return "not_met", None


def required_score(statuses: list[str]) -> float | None:
    scored = [s for s in statuses if s not in UNSCORED]
    return round(sum(WEIGHT.get(s, 0.0) for s in scored) / len(scored), 4) if scored else None


def verdict(rows: list[dict], threshold: float) -> tuple[str, str | None]:
    """rows: {rule_id, tier, status, flag, knockout_cleared} in run order. Returns (verdict, decided_by)."""
    kos = [r for r in rows if r["tier"] == "knockout"]
    for r in kos:
        if r["status"] in ("not_collected", "not_retrieved") or r["flag"]:
            return "pending_review", r["rule_id"]
    for r in kos:
        if not r["knockout_cleared"]:
            return "does_not_pass", r["rule_id"]
    gated = [r for r in rows if r["tier"] in ("knockout", "required")]
    score = required_score([r["status"] for r in gated])
    clean = all(r["status"] not in ("not_met", "not_found") for r in gated)
    if all(r["status"] == "met" for r in kos) and clean and score is not None and score >= threshold:
        return "passes", None
    scored = [r for r in gated if r["status"] not in UNSCORED] or gated
    worst = min(scored, key=lambda r: WEIGHT.get(r["status"], 0.0), default=None)
    return "passes_with_gaps", worst["rule_id"] if worst else None


def captured_on(run: dict) -> date | None:
    from src.report import _vendor_json

    raw = str(_vendor_json(run).get("date_collected") or "")[:10]
    try:
        return date.fromisoformat(raw)
    except ValueError:
        return None


def evaluate(run: dict) -> dict:
    """Status, flag and Knockout result per rule, plus scores and the verdict, for a v0.5 run."""
    from src.report import missing_parts, verified_quotes
    from src.status import load_passages_for, retrieval_gaps, rule_status, uncollected_pages
    from src.report import _vendor_json, _rulebook_file

    rules = {r["id"]: r for r in run.get("rules") or []}
    passages = load_passages_for(run)
    vendor_json = _vendor_json(run)
    context_only = _rulebook_file(run).get("context_only") or []
    captured = captured_on(run)
    rows = []
    for r in run["rounds"]:
        rule = rules.get(r["rule_id"], {})
        quotes = verified_quotes(r)
        stale = stale_parts(rule, quotes, captured)
        judged, flag = (judged_status(rule, r["verdict"], quotes, stale) if r.get("verdict") is not None
                        else (None, None))
        surfaced = [p["id"] for p in r.get("passages", [])]
        gaps = (retrieval_gaps(missing_parts(rule.get("parts") or [], quotes), surfaced, passages)
                if r.get("verdict") is not None else {})
        status = rule_status(r, judged == "met", gaps, uncollected_pages(rule, vendor_json, context_only))
        if status in ("partial", "not_met"):
            status = judged  # v0.5 decides between Partial and Not met by the evidenced pieces
        else:
            flag = None
        rows.append({"rule_id": r["rule_id"], "round": r["round"], "tier": r.get("tier") or rule.get("tier"),
                     "status": status, "flag": flag, "stale_parts": sorted(stale), "retrieval_gaps": gaps,
                     "knockout_cleared": knockout_cleared(rule, quotes) if r.get("knockout") else None})
    threshold = ((run.get("evaluation") or {}).get("verdict") or {}).get("passes_threshold", 0.75)
    complete = all(r.get("verdict") is not None for r in run["rounds"])
    result, decided_by = verdict(rows, threshold) if complete else ("does_not_pass", None)
    group = lambda tiers: [r["status"] for r in rows if r["tier"] in tiers]
    kos = [r for r in rows if r["tier"] == "knockout"]
    return {
        "rows": rows,
        "verdict": result,
        "decision": DECISION[result],
        "decided_by": decided_by,
        "required_score": required_score(group(("knockout", "required"))),
        "preferred_score": required_score(group(("preferred",))),
        "knockouts_cleared": {"cleared": sum(bool(r["knockout_cleared"]) for r in kos), "total": len(kos)},
        "passes_threshold": threshold,
    }
