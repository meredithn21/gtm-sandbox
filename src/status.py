"""Report status per rule (rulebook Section 2, plus not_retrieved). No model calls.

A status says why a rule is or isn't met. It never changes the verdict, the decision or the
quote check (score.py and verify.py are unchanged); it changes which fix steps are shown.

  met             buyer pass and a verified quote
  gated           not met, and the buyer flagged the evidence as behind a form, login or NDA
  partial         buyer said partial (or pass without a verified quote)
  not_met         buyer said fail or unverified on evidence the seller quoted
  not_retrieved   the seller found nothing, but a collected page has a passage the seller was not
                  given that contains a keyword of a missing part (checked before release)
  not_collected   the seller found nothing, and a page on the rule's collection list was not saved
  not_found       the seller found nothing in the reviewed sources

Retrieval gaps are also found per part on rules that are partly met: a missing part whose keywords
appear in a passage the seller was not given. Its fix step is held for a page check instead of shown
(unacceptable failure U3: never tell a vendor to publish what it already publishes). Keywords are a
search hint, not proof, so a held step is a question for the reviewer, not a finding.
"""

from __future__ import annotations

from src.ingest import Passage

LABELS = {  # used when a rulebook has no statuses block (baseline v0.1)
    "met": "Met",
    "partial": "Partial",
    "not_met": "Not met",
    "gated": "Gated",
    "not_found": "Not found in reviewed sources",
    "not_retrieved": "Not retrieved",
    "not_collected": "Not collected",
    "not_applicable": "Not applicable",
}
HOLD_REASON = "Not retrieved: a collected page the seller wasn't given may hold this. Check the page before release."


def load_passages_for(run: dict) -> list[Passage] | None:
    """Every passage of the run's vendor, or None when the vendor folder isn't available."""
    from src.ingest import load_passages

    folder = run.get("vendor_folder")
    if not folder:
        return None
    try:
        return load_passages(folder)[1]
    except (FileNotFoundError, KeyError, ValueError):
        return None


def retrieval_gaps(parts: list[dict], surfaced_ids: list[str], passages: list[Passage] | None) -> dict[str, list[str]]:
    """For each given part: the ids of passages the seller was NOT given that contain one of its keywords."""
    from src.report import _has_keyword

    if not passages:
        return {}
    surfaced = set(surfaced_ids)
    gaps = {}
    for part in parts:
        hits = [p.id for p in passages if p.id not in surfaced
                and any(_has_keyword(p.text, k) for k in part["keywords"])]
        if hits:
            gaps[part["id"]] = hits
    return gaps


def uncollected_pages(rule: dict, vendor_meta: dict, context_only: list[str]) -> list[str] | None:
    """Page ids on the rule's list that the vendor has no saved page for. None when the vendor's
    pages aren't tagged with types, so collection can't be checked. Types listed in vendor.json's
    "pages_not_found" were looked for and don't exist publicly, so they are not a collection gap."""
    pages = (vendor_meta or {}).get("pages") or {}
    tagged = [set(info.get("types") or []) for info in pages.values() if isinstance(info, dict)]
    if not any(tagged):
        return None
    have = set().union(*tagged)
    absent = set((vendor_meta or {}).get("pages_not_found") or [])
    return [p for p in rule.get("pages") or [] if p not in have and p not in context_only and p not in absent]


def rule_status(round_: dict, met: bool, gaps: dict, uncollected: list[str] | None) -> str | None:
    """The status for one round. None when an agent failed (no verdict)."""
    verdict = round_.get("verdict")
    if verdict is None:
        return None
    if met:
        return "met"
    if round_.get("gated"):
        return "gated"
    reply = (round_.get("seller") or {}).get("reply") or {}
    if reply.get("published") is False:  # the seller found nothing to quote
        if gaps:
            return "not_retrieved"
        if uncollected:
            return "not_collected"
        return "not_found"
    return "partial" if verdict in ("partial", "pass") else "not_met"


def labels_for(rulebook: dict | None) -> dict[str, str]:
    block = (rulebook or {}).get("statuses") or {}
    return {**LABELS, **{k: v["label"] for k, v in block.items() if isinstance(v, dict) and v.get("label")}}
