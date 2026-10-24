"""Builds the Friction Report data: recommended fixes, and the files the dashboard reads.

Fixes come from fixed templates filled with the rule's own evidence text, so no model
can invent advice. Every fix starts as "Draft, needs marketer approval"; the dashboard
records the marketer's Approve / Reject / Edit decision and exports it as review_log.json.

Usage (rebuild the dashboard data from every saved run):  python -m src.report
"""

from __future__ import annotations

import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DRAFT = "Draft, needs marketer approval"

# Which template applies is decided in code from the verdict and the quote check.
TEMPLATES = {
    "missing": "Publish {evidence_lc} on a public page, as plain text an AI agent can read and quote.",
    "incomplete": "Complete what you publish on this. The buyer's standard is: {evidence}. Put every part of it on one public page.",
    "unverifiable": "Make the claim checkable: state {evidence_lc} word for word on the page you cite, as plain text.",
}


def fix_kind(round_: dict) -> str | None:
    """Which template a round needs, or None when the rule was met (or the round errored)."""
    verdict, check = round_.get("verdict"), round_.get("quote_check")
    if verdict is None:
        return None  # an agent error is a system problem, not a content gap
    verified = check is not None and check["verified_count"] > 0
    if verdict == "pass" and verified:
        return None
    if verdict == "fail" or (check and check["status"] == "not_published"):
        return "missing"
    if verdict == "partial":
        return "incomplete"
    return "unverifiable"  # unverified, or a pass with no verified quote


def build_fixes(run: dict) -> list[dict]:
    rules = {r["id"]: r for r in run["rules"]}
    fixes = []
    for r in run["rounds"]:
        kind = fix_kind(r)
        if kind is None:
            continue
        evidence = rules[r["rule_id"]]["evidence"]
        buyer = r.get("buyer") or {}
        fixes.append({
            "id": f"fix-{r['rule_id']}",
            "rule_id": r["rule_id"],
            "round": r["round"],
            "must_have": r["must_have"],
            "kind": kind,
            "fix": TEMPLATES[kind].format(evidence=evidence, evidence_lc=evidence[:1].lower() + evidence[1:]),
            # Context for the reviewer only; it is model text and never part of the fix itself.
            "buyer_reason": (buyer.get("reply") or {}).get("reason"),
            "review_status": DRAFT,
        })
    return fixes


def _model(round_: dict, role: str, settings: dict) -> str:
    calls = (round_.get(role) or {}).get("calls") or []
    reported = next((c["model"] for c in calls if c.get("model")), None)
    return reported or settings[role].get("model") or "tool default (not reported)"


def build_report(run: dict, vendor_meta: dict) -> dict:
    """Everything the dashboard shows for one run, in one file."""
    from src.score import score_run

    scores = run.get("scores") or score_run(run)
    fixes = run.get("fixes") or build_fixes(run)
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
        rule_rows.append({
            "round": r["round"],
            "rule_id": r["rule_id"],
            "question": r["question"],
            "evidence": rules[r["rule_id"]]["evidence"],
            "must_have": r["must_have"],
            "verdict": r.get("verdict"),
            "met": next(s["met"] for s in scores["rules"] if s["rule_id"] == r["rule_id"]),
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
        "verdict": {k: scores[k] for k in ("decision", "gave_up_round", "complete", "rule_coverage",
                                           "must_have_coverage", "nice_to_have_coverage")},
        "rules": rule_rows,
        "disqualifications": [row for row in rule_rows if row["must_have"] and not row["met"]],
        "density": scores["density"],
        "fixes": fixes,
        "review_burden": {
            "unverified_replies": scores["review_items"],
            "fixes": len(fixes),
            "total": scores["review_items"] + len(fixes),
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
    if not run.get("scores"):
        run["scores"] = score_run(run, pages)
    return run


def build_dashboard_data(runs_dir: Path = ROOT / "runs", out_dir: Path = ROOT / "dashboard" / "data") -> dict:
    from src.ingest import VENDORS_DIR, load_vendor

    if out_dir.exists():
        shutil.rmtree(out_dir)
    (out_dir / "runs").mkdir(parents=True)

    vendors = []
    for folder in sorted(p for p in VENDORS_DIR.iterdir() if (p / "vendor.json").exists()):
        meta = json.loads((folder / "vendor.json").read_text())
        vendors.append({"folder": folder.name, "name": meta["name"], "role": meta.get("role", "test"),
                        "synthetic": meta.get("synthetic", False)})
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
                     "rules": {row["rule_id"]: {"verdict": row["verdict"], "met": row["met"],
                                                "must_have": row["must_have"]} for row in report["rules"]}})

    manifest = yaml_rules()
    index = {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "rules": manifest,
        "vendors": vendors,
        "runs": sorted(runs, key=lambda r: r["timestamp"], reverse=True),
    }
    (out_dir / "index.json").write_text(json.dumps(index, indent=1, ensure_ascii=False))
    return index


def yaml_rules() -> list[dict]:
    import yaml

    rules = yaml.safe_load((ROOT / "config" / "buyer_manifest.yaml").read_text())["rules"]
    return [{"id": r["id"], "question": r["question"], "must_have": r["must_have"]} for r in rules]


def main() -> None:
    index = build_dashboard_data()
    print(f"Wrote dashboard/data/index.json: {len(index['runs'])} run(s), {len(index['vendors'])} vendor(s).")
    for r in index["runs"]:
        print(f"  {r['run_id']}  {r['decision']}  gave up at {r['gave_up_round'] or '-'}")
    print("Open it with:  python -m http.server 8000 -d dashboard   then visit http://localhost:8000")


if __name__ == "__main__":
    main()
