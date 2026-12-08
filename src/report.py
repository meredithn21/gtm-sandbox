"""Builds the Friction Report data: improvement steps per gate, and the files the dashboard reads.

Each knockout and required gate in the rulebook lists its parts, with keywords and a fixed step
for each. A part is present when a verified quote contains one of its keywords; every missing
part of an unmet gate gets its step, at most three per gate. No model writes or picks a step.
Parts come from the rulebook file the run used (config/rulebooks/), read fresh, plus the vendor's
intake rules; runs saved before rulebooks were versioned used baseline v0.1.
A missing part whose keywords appear on a collected page the seller wasn't given is a possible
retrieval gap: its step is held for a page check instead of shown (src/status.py; U3).
Every step starts as "Draft, needs marketer approval"; the dashboard records the marketer's
Approve / Reject / Edit decision per step and exports it as review_log.json.

Usage (rebuild the dashboard data from every saved run):  python -m src.report
"""

from __future__ import annotations

import json
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DRAFT = "Draft, needs marketer approval"
MAX_STEPS = 3  # the dashboard has room for three steps per gate
FALLBACK_STEP = "Make this evidence quotable on a public page."


def load_parts(manifest_path: Path | None = None) -> dict[str, list[dict]]:
    """Parts per rule id, from a rulebook (default: baseline v0.1). Rules without parts are left out."""
    import yaml

    from src.rulebook import BASELINE

    rules = yaml.safe_load(Path(manifest_path or BASELINE).read_text())["rules"]
    return {r["id"]: r["parts"] for r in rules if r.get("parts")}


def rulebook_path(run: dict) -> str:
    """The rulebook a run used; runs saved before rulebooks were versioned used baseline v0.1."""
    from src.rulebook import BASELINE, RENAMED, rel

    path = (run.get("rulebook") or {}).get("path") or rel(BASELINE)
    return RENAMED.get(path, path)


def parts_for_run(run: dict) -> dict[str, list[dict]]:
    """Current parts for every rule in the run: its rulebook file, then the vendor's intake rules,
    then (for anything no longer in either) the parts saved in the run itself."""
    from src.rulebook import load_intake

    parts = load_parts(ROOT / rulebook_path(run))
    if run.get("vertical") and run.get("vendor_folder"):
        for rule in load_intake(run["vendor_folder"]).get("rules") or []:
            if rule.get("parts"):
                parts[rule["id"]] = rule["parts"]
    for rule in run.get("rules") or []:
        if rule.get("id") not in parts and rule.get("parts"):
            parts[rule["id"]] = rule["parts"]
    return parts


def _has_keyword(text: str, keyword: str) -> bool:
    """Whole-word match on normalized text, so "eu" never matches inside "queue".
    Symbols such as "$" match anywhere ("$10.99")."""
    from src.verify import normalize

    kw = normalize(keyword)
    left = r"(?<![a-z0-9])" if kw[:1].isalnum() else ""
    right = r"(?![a-z0-9])" if kw[-1:].isalnum() else ""
    return re.search(left + re.escape(kw) + right, normalize(text)) is not None


def missing_parts(parts: list[dict], verified_quotes: list[str]) -> list[dict]:
    """Parts with no keyword in any verified quote, in rulebook order."""
    return [p for p in parts if not any(_has_keyword(q, k) for q in verified_quotes for k in p["keywords"])]


def gate_steps(rule_id: str, met: bool, verdict: str | None, parts: list[dict], verified_quotes: list[str]) -> list[dict]:
    """The step count rule: met -> 0; unmet -> one per missing part, else the fallback; never above MAX_STEPS."""
    if met or verdict is None:
        return []  # a met gate needs nothing; an agent error is a system problem, not a content gap
    missing = missing_parts(parts, verified_quotes)
    if missing:
        steps = [{"part": p["id"], "part_name": p["name"], "text": p["step"]} for p in missing]
    else:
        steps = [{"part": None, "part_name": None, "text": FALLBACK_STEP}]
    return [{"id": f"step-{rule_id}-{s['part'] or 'quotable'}", **s, "review_status": DRAFT}
            for s in steps[:MAX_STEPS]]


def v05_steps(rule_id: str, met: bool, verdict: str | None, parts: list[dict], verified_quotes: list[str],
              stale: set[str]) -> list[dict]:
    """Rulebook v0.5: one step per missing (or stale) piece, also on a Met gate; an unmet gate with no
    missing piece gets the fallback. Never above MAX_STEPS."""
    if verdict is None:
        return []
    missing = [p for p in parts if p in missing_parts(parts, verified_quotes) or p["id"] in stale]
    steps = [{"part": p["id"], "part_name": p["name"], "text": p["step"]} for p in missing]
    if not steps and not met:
        steps = [{"part": None, "part_name": None, "text": FALLBACK_STEP}]
    return [{"id": f"step-{rule_id}-{s['part'] or 'quotable'}", **s, "review_status": DRAFT}
            for s in steps[:MAX_STEPS]]


def verified_quotes(round_: dict) -> list[str]:
    return [q["text"] for q in (round_.get("quote_check") or {}).get("quotes", []) if q.get("verified")]


def round_gaps(round_: dict, rule_parts: list[dict], passages) -> dict[str, list[str]]:
    """Missing parts of an unmet rule that may sit in a passage the seller wasn't given."""
    from src.score import rule_met
    from src.status import retrieval_gaps

    if rule_met(round_) or round_.get("verdict") is None:
        return {}
    surfaced = [p["id"] for p in round_.get("passages", [])]
    return retrieval_gaps(missing_parts(rule_parts, verified_quotes(round_)), surfaced, passages)


def build_steps(run: dict, parts: dict[str, list[dict]] | None = None, passages=None) -> list[dict]:
    """One block per gate in the Required group (knockout and required tiers), in run order.
    Preferred rules get no steps. Each gate and step carries the rule's fix owner. Steps for parts
    that may not have been retrieved go in held_steps, not steps. passages: every passage of the
    vendor (loaded from the vendor folder when not given; without them nothing is held)."""
    from src.evaluate import evaluate, uses_v05
    from src.score import is_knockout, rule_met
    from src.status import HOLD_REASON, load_passages_for

    parts = parts_for_run(run) if parts is None else parts
    passages = load_passages_for(run) if passages is None else passages
    rule_info = {r["id"]: r for r in run.get("rules") or [] if isinstance(r, dict) and r.get("id")}
    # Rulebook v0.5: Met follows the rule's met_standard, and a Met gate still gets a step for each
    # missing supporting piece (or stale date); without the vendor folder nothing is held.
    v05 = {row["rule_id"]: row for row in evaluate(run)["rows"]} if uses_v05(run) else None
    gates = []
    for r in run["rounds"]:
        if not r["must_have"]:
            continue
        verified = verified_quotes(r)
        met = v05[r["rule_id"]]["status"] == "met" if v05 else rule_met(r)
        rule_parts = parts.get(r["rule_id"], [])
        owner = rule_info.get(r["rule_id"], {}).get("fix_owner")
        gaps = (v05[r["rule_id"]]["retrieval_gaps"] if passages else {}) if v05 else round_gaps(r, rule_parts, passages)
        planned = (v05_steps(r["rule_id"], met, r.get("verdict"), rule_parts, verified,
                             set(v05[r["rule_id"]]["stale_parts"])) if v05
                   else gate_steps(r["rule_id"], met, r.get("verdict"), rule_parts, verified))
        steps, held = [], []
        for step in planned:
            step["owner"] = owner
            if step["part"] in gaps:
                held.append({**step, "hold_reason": HOLD_REASON, "passages": gaps[step["part"]]})
            else:
                steps.append(step)
        gates.append({
            "id": f"gate-{r['rule_id']}",
            "rule_id": r["rule_id"],
            "must_have": True,
            "knockout": is_knockout(r),
            "fix_owner": owner,
            "met": met,
            "verdict": r.get("verdict"),
            "parts": [{"id": p["id"], "name": p["name"]} for p in rule_parts],
            "missing_parts": [p["id"] for p in missing_parts(rule_parts, verified)],
            "steps": steps,
            "held_steps": held,
            # Context for the reviewer only; it is model text and never part of a step.
            "buyer_reason": (((r.get("buyer") or {}).get("reply")) or {}).get("reason"),
        })
    return gates


def step_count(gates: list[dict]) -> int:
    return sum(len(g["steps"]) for g in gates)


def held_count(gates: list[dict]) -> int:
    return sum(len(g.get("held_steps") or []) for g in gates)


def _vendor_json(run: dict) -> dict:
    from src.ingest import VENDORS_DIR

    path = VENDORS_DIR / str(run.get("vendor_folder")) / "vendor.json"
    return json.loads(path.read_text()) if path.exists() else {}


def _rulebook_file(run: dict) -> dict:
    import yaml

    path = ROOT / rulebook_path(run)
    return (yaml.safe_load(path.read_text()) or {}) if path.exists() else {}


def _model(round_: dict, role: str, settings: dict) -> str:
    calls = (round_.get(role) or {}).get("calls") or []
    reported = next((c["model"] for c in calls if c.get("model")), None)
    return reported or settings[role].get("model") or "tool default (not reported)"


def build_report(run: dict, vendor_meta: dict) -> dict:
    """Everything the dashboard shows for one run, in one file."""
    from src.score import is_knockout, score_run
    from src.status import labels_for, load_passages_for, rule_status, uncollected_pages

    scores = run.get("scores") or score_run(run)
    passages = load_passages_for(run)
    parts = parts_for_run(run)
    book = _rulebook_file(run)
    labels = labels_for(book)
    vendor_json = _vendor_json(run)
    gates = build_steps(run, parts, passages)  # always from the current rulebook, so old runs get the same step rules
    rules = {r["id"]: r for r in run["rules"]}
    rounds = run["rounds"]
    calls = [c for r in rounds for role in ("seller", "buyer") if r.get(role) for c in r[role]["calls"]]
    costs = [c["list_cost_usd"] for c in calls if c.get("list_cost_usd") is not None]
    first = rounds[0] if rounds else {}

    rule_rows = []
    for r in rounds:
        seller = (r.get("seller") or {}).get("reply") or {}
        buyer = ((r.get("buyer") or {}).get("reply")) or {}
        check = r.get("quote_check") or {}
        info = rules[r["rule_id"]]
        scored = next(s for s in scores["rules"] if s["rule_id"] == r["rule_id"])
        met = scored["met"]
        gaps = ((scores.get("retrieval_gaps") or {}).get(r["rule_id"], {}) if "status" in scored
                else round_gaps(r, parts.get(r["rule_id"], []), passages))
        uncollected = uncollected_pages(info, vendor_json, book.get("context_only") or [])
        # Rulebook v0.5 runs carry their status from src/evaluate.py; earlier runs use src/status.py.
        status = scored["status"] if "status" in scored else rule_status(r, met, gaps, uncollected)
        rule_rows.append({
            "round": r["round"],
            "rule_id": r["rule_id"],
            "code": info.get("code"),
            "name": info.get("name"),
            "stage": info.get("stage"),
            "pack": info.get("pack"),
            "tier": info.get("tier") or ("knockout" if r["must_have"] else "preferred"),
            "fix_owner": info.get("fix_owner"),
            "time_bound": info.get("time_bound"),
            "question": r["question"],
            "evidence": info["evidence"],
            "must_have": r["must_have"],
            "knockout": is_knockout(r),
            "gated": bool(r.get("gated")),
            "verdict": r.get("verdict"),
            "met": met,
            "knockout_piece_met": next(s.get("knockout_piece_met") for s in scores["rules"] if s["rule_id"] == r["rule_id"]),
            "status": status,
            "status_label": labels.get(status),
            "status_rule": "v0.5" if "status" in scored else None,
            "review_flag": scored.get("flag"),
            "stale_parts": scored.get("stale_parts") or [],
            "retrieval_gaps": gaps,
            "uncollected_pages": uncollected,
            "published": seller.get("published"),
            "answer": seller.get("answer"),
            "quotes": check.get("quotes", []),
            "quote_status": check.get("status"),
            "buyer_reason": buyer.get("reason"),
            "follow_up": buyer.get("follow_up"),
            "passages": [p["id"] for p in r.get("passages", [])],
            "error": None if r.get("verdict") else ((r.get("buyer") or r.get("seller") or {}).get("error")),
        })

    return {
        "run_id": run["run_id"],
        "timestamp": run["timestamp"],
        "vendor": run["vendor"],
        "vendor_folder": run["vendor_folder"],
        "role": vendor_meta.get("role", "test"),
        "synthetic": run["synthetic"],
        "models": {"seller": _model(first, "seller", run["settings"]), "buyer": _model(first, "buyer", run["settings"])},
        "providers": {"seller": run["settings"]["seller"]["provider"], "buyer": run["settings"]["buyer"]["provider"]},
        "settings": {k: run["settings"][k] for k in ("temperature", "max_rounds", "top_k") if k in run["settings"]},
        "settings_file": run.get("settings_file"),
        "rulebook": {"path": rulebook_path(run), "version": (run.get("rulebook") or {}).get("version", "0.1")},
        "vertical": run.get("vertical"),
        "not_applicable": run.get("not_applicable", []),
        "tier_overrides": run.get("tier_overrides", {}),
        "verdict": {k: scores.get(k) for k in ("decision", "gave_up_round", "complete", "rule_coverage",
                                               "must_have_coverage", "nice_to_have_coverage", "knockout_coverage", "gaps",
                                               "rulebook_verdict", "decided_by", "required_score", "preferred_score",
                                               "knockouts_cleared", "passes_threshold")
                    if k in scores},
        "rules": rule_rows,
        "rule_order": [row["rule_id"] for row in rule_rows],
        "disqualifications": [row for row in rule_rows if row["knockout"] and not row["met"]
                              and row["knockout_piece_met"] is not True],
        "gaps": [row for row in rule_rows if row["rule_id"] in (scores.get("gaps") or [])],
        "retest_watchlist": [{"rule_id": row["rule_id"], "trigger": row["time_bound"]}
                             for row in rule_rows if row["time_bound"]],
        "density": scores["density"],
        "improvements": gates,
        "review_burden": {
            "unverified_replies": scores["review_items"],
            "steps": step_count(gates),
            "held_steps": held_count(gates),
            "total": scores["review_items"] + step_count(gates) + held_count(gates),
        },
        "run_details": {
            "calls": len(calls),
            "input_tokens": sum(c["input_tokens"] or 0 for c in calls),
            "output_tokens": sum(c["output_tokens"] or 0 for c in calls),
            "model_seconds": round(sum(c["seconds"] for c in calls), 2),
            "wall_seconds": run["totals"]["wall_seconds"],
            "list_cost_usd": round(sum(costs), 4) if costs else None,
            "cost_note": "List-price estimate from Claude calls only; Codex reports none. Not billed per call on subscription plans.",
            "temperature_applied": any(c.get("temperature_applied") for c in calls),
        },
    }


def _prepare(run: dict, pages: dict[str, str]) -> dict:
    """Bring a run saved by an older version up to date (quote checks, scores) without changing its results."""
    from src.score import score_run
    from src.verify import check_reply

    for r in run["rounds"]:
        if "quote_check" not in r:
            reply = (r.get("seller") or {}).get("reply")
            r["quote_check"] = check_reply(reply, pages) if reply else None
    # The Knockout-piece fields come from the run's rulebook file, read fresh, so a saved run is
    # decided by the current knockout rule; the agents' verdicts and quotes are never changed.
    current = {r["id"]: r for r in (_rulebook_file(run).get("rules") or [])}
    for rule in run.get("rules") or []:
        for key in ("knockout_part", "knockout_keywords", "knockout_match", "met_standard", "parts"):
            if key in current.get(rule.get("id"), {}):
                rule[key] = current[rule["id"]][key]
    if run.get("evaluation") and _rulebook_file(run).get("evaluation"):
        run["evaluation"] = _rulebook_file(run)["evaluation"]
    run["scores"] = score_run(run, pages)  # baseline runs (no knockout_part) score exactly as before
    return run


def build_dashboard_data(runs_dir: Path = ROOT / "runs", out_dir: Path = ROOT / "dashboard" / "data") -> dict:
    from src.ingest import VENDORS_DIR, load_vendor
    from src.rulebook import RULEBOOKS, pick_rulebook, rel

    if out_dir.exists():
        shutil.rmtree(out_dir)
    (out_dir / "runs").mkdir(parents=True)

    vendors = []
    for folder in sorted(p for p in VENDORS_DIR.iterdir() if (p / "vendor.json").exists()):
        meta = json.loads((folder / "vendor.json").read_text())
        vendors.append({"folder": folder.name, "name": meta["name"], "role": meta.get("role", "test"),
                        "synthetic": meta.get("synthetic", False), "vertical": meta.get("vertical"),
                        "rulebook": rel(pick_rulebook(meta))})
    meta_by_folder = {v["folder"]: v for v in vendors}

    runs = []
    for path in sorted(runs_dir.glob("*.json")):
        run = json.loads(path.read_text())
        pages = load_vendor(run["vendor_folder"])["pages"]
        report = build_report(_prepare(run, pages), meta_by_folder.get(run["vendor_folder"], {}))
        (out_dir / "runs" / path.name).write_text(json.dumps(report, indent=1, ensure_ascii=False))
        runs.append({"run_id": report["run_id"], "file": f"runs/{path.name}", "vendor": report["vendor"],
                     "vendor_folder": report["vendor_folder"], "timestamp": report["timestamp"],
                     "decision": report["verdict"]["decision"],
                     "gave_up_round": report["verdict"]["gave_up_round"],
                     "rulebook": report["rulebook"]["path"],
                     **{k: report["verdict"][k] for k in ("decided_by", "required_score", "preferred_score",
                                                          "knockouts_cleared") if k in report["verdict"]},
                     "rules": {row["rule_id"]: {"verdict": row["verdict"], "met": row["met"],
                                                "must_have": row["must_have"], "knockout": row["knockout"],
                                                **({"status": row["status"], "status_rule": row["status_rule"]}
                                                   if row["status_rule"] else {})}
                               for row in report["rules"]}})

    archived = archived_run_ids(runs)
    for r in runs:
        r["archived"] = r["run_id"] in archived

    from src.rulebook import BASELINE, METHODS

    index = {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "rules": yaml_rules(BASELINE),  # kept for older dashboard code; use "rulebooks"
        "rulebooks": {rel(path): yaml_rules(path) for path in sorted(RULEBOOKS.glob("*.yaml"))},
        "methods_rulebook": rel(METHODS),  # the rulebook the Methods page explains
        "vendors": vendors,
        "runs": sorted(runs, key=lambda r: r["timestamp"], reverse=True),
    }
    (out_dir / "index.json").write_text(json.dumps(index, indent=1, ensure_ascii=False))
    return index


def archived_run_ids(runs: list[dict], path: Path = ROOT / "config" / "archived_runs.yaml") -> set[str]:
    """Run ids that Run History shows in its Archive: runs before archive_before, plus archive_runs.

    Display only; scoring, ranking and the reports are unchanged.
    """
    import yaml

    if not path.exists():
        return set()
    cfg = yaml.safe_load(path.read_text()) or {}
    before = cfg.get("archive_before")
    ids = set(cfg.get("archive_runs") or [])
    if before:
        cutoff = str(before)  # YYYY-MM-DD; run timestamps are ISO 8601 in UTC, so they compare as text
        ids |= {r["run_id"] for r in runs if r["timestamp"][:10] < cutoff}
    return ids


def yaml_rules(path: Path) -> list[dict]:
    """A rulebook's rules for the dashboard, in file order, with group (must_have) and knockout flags."""
    import yaml

    from src.rulebook import normalize_rule

    rules = [normalize_rule(r) for r in yaml.safe_load(Path(path).read_text())["rules"]]
    return [{"id": r["id"], "code": r.get("code"), "name": r.get("name"), "question": r["question"],
             "must_have": r["must_have"], "knockout": r["knockout"], "tier": r["tier"],
             "stage": r.get("stage"), "pack": r.get("pack"), "methods": r.get("methods")} for r in rules]


def main() -> None:
    index = build_dashboard_data()
    print(f"Wrote dashboard/data/index.json: {len(index['runs'])} run(s), {len(index['vendors'])} vendor(s).")
    for r in index["runs"]:
        print(f"  {r['run_id']}  {r['decision']}  gave up at {r['gave_up_round'] or '-'}")
    print("Open it with:  python -m http.server 8000 -d dashboard   then visit http://localhost:8000")


if __name__ == "__main__":
    main()
