"""Builds the Friction Report data: improvement steps per gate, and the files the dashboard reads.

Each must-have gate in the rulebook lists its required parts, with keywords and a fixed step
for each. A part is present when a verified quote contains one of its keywords; every missing
part of an unmet gate gets its step, at most three per gate. No model writes or picks a step.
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


def load_parts(manifest_path: Path = ROOT / "config" / "buyer_manifest.yaml") -> dict[str, list[dict]]:
    """Required parts per rule id, from the rulebook. Rules without parts are left out."""
    import yaml

    rules = yaml.safe_load(manifest_path.read_text())["rules"]
    return {r["id"]: r["parts"] for r in rules if r.get("parts")}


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


def build_steps(run: dict, parts: dict[str, list[dict]] | None = None) -> list[dict]:
    """One block per must-have gate, in rulebook order. Nice-to-have rules get no steps."""
    from src.score import rule_met

    parts = load_parts() if parts is None else parts
    gates = []
    for r in run["rounds"]:
        if not r["must_have"]:
            continue
        check = r.get("quote_check") or {}
        verified = [q["text"] for q in check.get("quotes", []) if q.get("verified")]
        met = rule_met(r)
        rule_parts = parts.get(r["rule_id"], [])
        gates.append({
            "id": f"gate-{r['rule_id']}",
            "rule_id": r["rule_id"],
            "must_have": True,
            "met": met,
            "verdict": r.get("verdict"),
            "parts": [{"id": p["id"], "name": p["name"]} for p in rule_parts],
            "missing_parts": [p["id"] for p in missing_parts(rule_parts, verified)],
            "steps": gate_steps(r["rule_id"], met, r.get("verdict"), rule_parts, verified),
            # Context for the reviewer only; it is model text and never part of a step.
            "buyer_reason": (((r.get("buyer") or {}).get("reply")) or {}).get("reason"),
        })
    return gates


def step_count(gates: list[dict]) -> int:
    return sum(len(g["steps"]) for g in gates)


def _model(round_: dict, role: str, settings: dict) -> str:
    calls = (round_.get(role) or {}).get("calls") or []
    reported = next((c["model"] for c in calls if c.get("model")), None)
    return reported or settings[role].get("model") or "tool default (not reported)"


def build_report(run: dict, vendor_meta: dict) -> dict:
    """Everything the dashboard shows for one run, in one file."""
    from src.score import score_run

    scores = run.get("scores") or score_run(run)
    gates = build_steps(run)  # always from the current rulebook, so old runs get the same step rules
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
        "improvements": gates,
        "review_burden": {
            "unverified_replies": scores["review_items"],
            "steps": step_count(gates),
            "total": scores["review_items"] + step_count(gates),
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
        # Page URLs let the Results page link each quote to the public page it came from.
        vendors.append({"folder": folder.name, "name": meta["name"], "role": meta.get("role", "test"),
                        "synthetic": meta.get("synthetic", False),
                        "pages": {f"pages/{name}": page.get("url") for name, page in meta.get("pages", {}).items()}})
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
        **buyer_config(),
        "vendors": vendors,
        "runs": sorted(runs, key=lambda r: r["timestamp"], reverse=True),
    }
    (out_dir / "index.json").write_text(json.dumps(index, indent=1, ensure_ascii=False))
    return index


def yaml_rules() -> list[dict]:
    import yaml

    rules = yaml.safe_load((ROOT / "config" / "buyer_manifest.yaml").read_text())["rules"]
    return [{"id": r["id"], "question": r["question"], "must_have": r["must_have"]} for r in rules]


def buyer_config() -> dict:
    """The buyer-side checklist and verdict rule from the rulebook, passed through for the dashboard."""
    import yaml

    manifest = yaml.safe_load((ROOT / "config" / "buyer_manifest.yaml").read_text())
    return {key: manifest[key] for key in ("buyer_requirements", "added_requirement_limit", "verdict_rule")}


def main() -> None:
    index = build_dashboard_data()
    print(f"Wrote dashboard/data/index.json: {len(index['runs'])} run(s), {len(index['vendors'])} vendor(s).")
    for r in index["runs"]:
        print(f"  {r['run_id']}  {r['decision']}  gave up at {r['gave_up_round'] or '-'}")
    print("Open it with:  python -m http.server 8000 -d dashboard   then visit http://localhost:8000")


if __name__ == "__main__":
    main()
