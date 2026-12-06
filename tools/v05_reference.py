"""Reference implementation of the Vettro rulebook v0.5 evaluation block.

Plain Python, no engine imports, so it can be ported into src/status.py. It reads
regulated_v0.5.yaml and implements: piece check, status_rule (with review flags),
knockout_match, required_score and the verdict. Run it directly to run the checks.

    python3 -m tools.v05_reference
"""
import re
import sys

import yaml

STALE = {"audit_period", "pci_date", "soc1_named", "hitrust_date"}


def has_kw(text, keywords):
    """Whole-word, case-insensitive match (as in v0.4). Keywords with symbols match as written."""
    t = text.lower()
    for kw in keywords:
        k = re.escape(kw.lower())
        if re.search(rf"(?<![a-z0-9]){k}(?![a-z0-9])", t):
            return True
    return False


def evidenced_parts(rule, quotes, stale_parts=()):
    """quotes: verified quote strings the buyer cited for this rule."""
    found = set()
    for p in rule.get("parts", []):
        if p["id"] in stale_parts and p["id"] in STALE:
            continue
        if any(has_kw(q, p["keywords"]) for q in quotes):
            found.add(p["id"])
    return found


def knockout_cleared(rule, quotes):
    km = rule.get("knockout_match")
    if km:
        for combo in km["any_of"]:
            if any(all(has_kw(q, group) for group in combo) for q in quotes):
                return True
        return False
    # H1 keeps the v0.4 test: the knockout part itself
    part = next(p for p in rule["parts"] if p["id"] == rule["knockout_part"])
    return any(has_kw(q, part["keywords"]) for q in quotes)


def rule_status(rule, buyer, quotes, stale_parts=()):
    """buyer: 'pass' | 'partial' | 'fail'. Returns (status, flag)."""
    ms = rule["met_standard"]
    if "basis" in ms:  # no parts: buyer rating decides, as in v0.4
        if buyer == "pass" and quotes:
            return "met", None
        return ("partial", None) if quotes else ("not_met", None)
    found = evidenced_parts(rule, quotes, stale_parts)
    stale_hit = bool(set(stale_parts) & STALE & {p["id"] for p in rule.get("parts", [])})
    reached = set(ms["core"]) <= found and len(found) >= ms["min_pieces"] and not stale_hit
    if reached and buyer in ("pass", "partial"):
        return "met", None
    if reached and buyer == "fail":
        return "partial", "review_buyer_fail"
    if found:
        flag = "review_buyer_pass" if buyer == "pass" else None
        return "partial", flag
    return "not_met", None


def required_score(statuses):
    """statuses: list of status strings for applicable Knockout and Required rules."""
    weight = {"met": 1.0, "partial": 0.5, "gated": 0.5}
    scored = [s for s in statuses if s not in ("not_retrieved", "not_collected", "not_applicable")]
    if not scored:
        return None
    return sum(weight.get(s, 0.0) for s in scored) / len(scored)


def verdict(results, threshold):
    """results: list of dicts {code, tier, status, ko_cleared, flag}. Run order preserved."""
    kos = [r for r in results if r["tier"] == "knockout"]
    for r in kos:
        if r["status"] in ("not_collected", "not_retrieved") or r["flag"]:
            return "pending_review", r["code"]
    for r in kos:
        if not r["ko_cleared"]:
            return "does_not_pass", r["code"]
    gated = [r for r in results if r["tier"] in ("knockout", "required")]
    score = required_score([r["status"] for r in gated])
    clean = all(r["status"] not in ("not_met", "not_found") for r in gated)
    if all(r["status"] == "met" for r in kos) and clean and score is not None and score >= threshold:
        return "passes", f"required_score {score:.0%}"
    worst = min(gated, key=lambda r: {"met": 2, "partial": 1, "gated": 1}.get(r["status"], 0))
    return "passes_with_gaps", worst["code"]


# ---------------- checks ----------------
def _checks(book):
    rules = {r["code"]: r for r in book["rules"]}
    c3, f1, c5, c7 = rules["C3"], rules["F1"], rules["C5"], rules["C7"]

    # Knockout loophole closed
    assert not knockout_cleared(f1, ["We share data with our service providers."])
    assert not knockout_cleared(f1, ["Level 1 support is available 24/7."])
    assert knockout_cleared(f1, ["We are a PCI DSS Level 1 Service Provider."])
    assert not knockout_cleared(f1, ["We are PCI DSS compliant."])
    assert knockout_cleared(c3, ["We hold a SOC 2 Type II report."])
    assert not knockout_cleared(c3, ["We completed a SOC 2 Type I audit."])
    assert not knockout_cleared(c3, ["Our Type 2 controls are reviewed yearly."])
    assert knockout_cleared(c3, ["Certified to ISO/IEC 27001 by BSI."])

    # Met threshold is reachable without every piece
    q = ["Data is encrypted in transit using TLS 1.2 and at rest with AES-256."]
    assert rule_status(c5, "partial", q) == ("met", None)          # key management missing: still Met
    assert rule_status(c5, "fail", q) == ("partial", "review_buyer_fail")
    assert rule_status(c5, "pass", ["We use TLS for all traffic."]) == ("partial", "review_buyer_pass")
    assert rule_status(c7, "partial", ["See our list of subprocessors."]) == ("met", None)
    assert rule_status(c5, "fail", ["We take security seriously."]) == ("not_met", None)

    # Stale period does not count toward Met
    c3q = ["SOC 2 Type II report, audit period ending March 2025."]
    assert rule_status(c3, "pass", c3q) == ("met", None)
    assert rule_status(c3, "pass", c3q, stale_parts={"audit_period"})[0] == "partial"

    # Scoring and verdict
    assert required_score(["met", "partial", "not_met", "not_retrieved"]) == 0.5
    base = dict(flag=None, ko_cleared=True)
    r = [dict(code="C3", tier="knockout", status="partial", **base),
         dict(code="C1", tier="required", status="not_met", **base)]
    assert verdict(r, 0.75) == ("passes_with_gaps", "C1")
    r[0]["ko_cleared"] = False
    assert verdict(r, 0.75) == ("does_not_pass", "C3")
    ok = [dict(code=c, tier=t, status=s, **base) for c, t, s in
          [("C3", "knockout", "met"), ("C1", "required", "met"), ("C2", "required", "met"),
           ("C4", "required", "partial")]]
    assert verdict(ok, 0.75)[0] == "passes"   # 87.5%, nothing Not met
    print("all checks passed")


if __name__ == "__main__":
    _checks(yaml.safe_load(open(sys.argv[1] if len(sys.argv) > 1 else "config/rulebooks/regulated_v0.5.yaml")))
