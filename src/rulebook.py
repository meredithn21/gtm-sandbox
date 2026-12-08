"""Loads a rulebook and picks the rules one vendor is tested on. No model calls.

Two rulebooks live in config/rulebooks/:
  baseline_v0.1.yaml   the original five rules and generic buyer (team of 50). Used for vendors
                       with no "vertical" in vendor.json, and as baseline B0 for any vendor.
  regulated_v0.4.yaml  the regulated rulebook (default; frozen Nov 13 2026): core rules, a healthcare
                       or fintech pack, and up to four intake rules per vendor. Used for vendors whose
                       vendor.json names a "vertical" ("healthcare" or "fintech").
  regulated_v0.3.yaml  the previous regulated rulebook, kept unchanged; use it with --rulebook.

Tiers (regulated rulebook): knockout, required, preferred. A rule without a tier (the
baseline rulebook) is a knockout when must_have is true and preferred otherwise, so the
baseline behaves exactly as it did before tiers existed.

Usage (show a vendor's rule set, no model calls):  python -m src.rulebook <vendor> [--rulebook PATH]
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
RULEBOOKS = ROOT / "config" / "rulebooks"
BASELINE = RULEBOOKS / "baseline_v0.1.yaml"
REGULATED = RULEBOOKS / "regulated_v0.4.yaml"
# Rulebook files that were renamed: runs keep the path they recorded; reading uses the new file.
RENAMED = {"config/rulebooks/regulated_v0.4_draft.yaml": "config/rulebooks/regulated_v0.4.yaml"}
METHODS = RULEBOOKS / "regulated_v0.5.yaml"  # the rulebook the website's Methods page explains (and the saved runs use)
VENDORS_DIR = ROOT / "data" / "vendors"

TIERS = ("knockout", "required", "preferred")
MAX_PARTS = 3  # one fixed step per part, at most three per rule


def rel(path: Path) -> str:
    path = Path(path).resolve()
    return str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path)


def load(path: Path) -> dict:
    return yaml.safe_load(Path(path).read_text())


def tier_of(rule: dict) -> str:
    """The rule's tier, with the baseline rulebook's must_have flag mapped onto it."""
    if rule.get("tier"):
        return rule["tier"]
    return "knockout" if rule.get("must_have") else "preferred"


def normalize_rule(rule: dict, tier: str | None = None) -> dict:
    """A copy of the rule with tier, must_have and knockout always set."""
    out = dict(rule)
    out["tier"] = tier or tier_of(rule)
    out["must_have"] = out["tier"] in ("knockout", "required")  # the Required group in the report
    out["knockout"] = out["tier"] == "knockout"                 # decides Disqualified
    if "evidence" not in out and out.get("checklist"):
        out["evidence"] = "; ".join(out["checklist"])
    return out


def pick_rulebook(meta: dict, override: Path | str | None = None) -> Path:
    """An explicit path wins; otherwise a vendor with a vertical gets the regulated rulebook."""
    if override:
        path = Path(override)
        return path if path.is_absolute() else (ROOT / path)
    return REGULATED if meta.get("vertical") else BASELINE


def load_intake(vendor: str) -> dict:
    """data/vendors/<vendor>/intake.yaml, written from the intake call. Empty if there is none."""
    path = VENDORS_DIR / vendor / "intake.yaml"
    return (yaml.safe_load(path.read_text()) or {}) if path.exists() else {}


def select_rules(manifest: dict, meta: dict, intake: dict, max_rounds: int) -> dict:
    """The rules this vendor is tested on, in run order.

    Baseline rulebook (no run_sets): the first max_rounds rules, as before.
    Regulated rulebook: the vertical's run order; rules marked not applicable at intake are
    left out; intake rules fill the I1, I2 ... slots; free slots are filled from fill_order;
    the run set's and the intake's tier overrides are applied; capped at max_rules_per_run.
    """
    if not manifest.get("run_sets"):
        return {"rules": [normalize_rule(r) for r in manifest["rules"][:max_rounds]],
                "vertical": None, "not_applicable": [], "tier_overrides": {}}

    vertical = meta.get("vertical")
    run_set = manifest["run_sets"].get(vertical)
    if not run_set:
        raise ValueError(f"vendor.json vertical must be one of {sorted(manifest['run_sets'])}, got {vertical!r}")

    by_id = {r["id"]: r for r in manifest["rules"]}
    intake_rules = intake.get("rules") or []
    for r in intake_rules:
        if r["id"] in by_id:
            raise ValueError(f"intake rule id {r['id']!r} clashes with a rulebook rule")
    not_applicable = list(intake.get("not_applicable") or [])
    overrides = {k: {"tier": v, "reason": "Run set for this vertical"} for k, v in (run_set.get("tier_overrides") or {}).items()}
    for rule_id, change in (intake.get("tier_overrides") or {}).items():
        if not change.get("reason"):
            raise ValueError(f"intake tier override for {rule_id} needs a reason")
        overrides[rule_id] = {"tier": change["tier"], "reason": change["reason"]}

    cap = min(manifest.get("max_rules_per_run", max_rounds), max_rounds)
    intake_queue = list(intake_rules)
    chosen = []
    for slot in run_set["order"]:
        if slot == "intake":
            if intake_queue:
                chosen.append(intake_queue.pop(0))
        elif slot not in not_applicable:
            chosen.append(by_id[slot])
    for rule_id in run_set.get("fill_order", []):
        if len(chosen) >= cap:
            break
        if rule_id not in not_applicable and all(r["id"] != rule_id for r in chosen):
            chosen.append(by_id[rule_id])

    rules = []
    for rule in chosen[:cap]:
        change = overrides.get(rule["id"])
        rules.append(normalize_rule(rule, change["tier"] if change else None))
    return {"rules": rules, "vertical": vertical, "not_applicable": not_applicable,
            "tier_overrides": {k: v for k, v in overrides.items() if any(r["id"] == k for r in rules)}}


def rules_for_vendor(vendor: str, meta: dict, settings: dict, override: Path | str | None = None) -> dict:
    """Everything simulate.py needs about the rulebook for one vendor."""
    path = pick_rulebook(meta, override)
    manifest = load(path)
    intake = load_intake(vendor) if manifest.get("run_sets") else {}
    picked = select_rules(manifest, meta, intake, settings["max_rounds"])
    return {"path": rel(path), "version": str(manifest.get("version", "0.1")),
            "buyer_profile": manifest.get("buyer_profile"),
            "evaluation": manifest.get("evaluation"),  # v0.5: status, verdict, score and search rules
            **picked}


def check_rule(rule: dict, where: str) -> list[str]:
    problems = []
    for key in ("id", "question"):
        if not rule.get(key):
            problems.append(f"{where}: missing {key}")
    if rule.get("tier") and rule["tier"] not in TIERS:
        problems.append(f"{where}: tier must be one of {TIERS}")
    if not (rule.get("evidence") or rule.get("checklist")):
        problems.append(f"{where}: needs evidence or checklist")
    copy = rule.get("methods")
    if copy is not None and not (copy.get("headline") and copy.get("looks") and copy.get("short")):
        problems.append(f"{where}: methods copy needs headline, looks and short")
    if tier_of(rule) in ("knockout", "required"):
        parts = rule.get("parts") or []
        if not parts:
            problems.append(f"{where}: knockout and required rules need parts (keywords and a fixed step each)")
        if len(parts) > MAX_PARTS:
            problems.append(f"{where}: at most {MAX_PARTS} parts")
        for p in parts:
            if not (p.get("id") and p.get("name") and p.get("keywords") and p.get("step")):
                problems.append(f"{where}: part {p.get('id')!r} needs id, name, keywords and step")
    return problems


def validate(manifest: dict) -> list[str]:
    """Problems with a rulebook file, as plain sentences. An empty list means it is usable."""
    problems = []
    ids = [r.get("id") for r in manifest.get("rules", [])]
    if len(ids) != len(set(ids)):
        problems.append("rule ids must be unique")
    for r in manifest.get("rules", []):
        problems += check_rule(r, r.get("id", "?"))
    cap = manifest.get("max_rules_per_run")
    for name, run_set in (manifest.get("run_sets") or {}).items():
        for slot in run_set.get("order", []) + run_set.get("fill_order", []):
            if slot != "intake" and slot not in ids:
                problems.append(f"run set {name}: unknown rule {slot!r}")
        if cap and len(run_set.get("order", [])) > cap:
            problems.append(f"run set {name}: order is longer than max_rules_per_run")
        for rule_id, tier in (run_set.get("tier_overrides") or {}).items():
            if rule_id not in ids or tier not in TIERS:
                problems.append(f"run set {name}: bad tier override {rule_id}: {tier}")
    return problems


def main() -> None:
    from src.ingest import load_vendor

    parser = argparse.ArgumentParser(description="Show the rules a vendor will be tested on.")
    parser.add_argument("vendor")
    parser.add_argument("--rulebook", help="path to a rulebook (default: picked from vendor.json)")
    parser.add_argument("--settings", default=str(ROOT / "config" / "settings.yaml"))
    args = parser.parse_args()

    meta = load_vendor(args.vendor)["meta"]
    info = rules_for_vendor(args.vendor, meta, yaml.safe_load(Path(args.settings).read_text()), args.rulebook)
    problems = validate(load(ROOT / info["path"]))
    print(f"{args.vendor}: {info['path']} (v{info['version']}), vertical {info['vertical'] or '-'}")
    for i, r in enumerate(info["rules"], 1):
        note = f"  (tier changed: {info['tier_overrides'][r['id']]['reason']})" if r["id"] in info["tier_overrides"] else ""
        print(f"  {i:2}. {r.get('code', ''):4} {r['id']:34} {r['tier']}{note}")
    if info["not_applicable"]:
        print(f"  Not applicable: {', '.join(info['not_applicable'])}")
    print("Rulebook problems: " + ("none" if not problems else json.dumps(problems, indent=1)))


if __name__ == "__main__":
    main()
