"""Runs every test vendor x setup x repeat and writes the test table and metrics.

A batch goes in results/<batch_id>/: the run files it made (runs.json), test_table.csv
with the assignment's columns, and metrics.json. Practice vendors are never included.

Usage:
  python -m src.run_tests                      # show the plan and its size; makes no model calls
  python -m src.run_tests --yes                # run it (each case is about 10 model calls)
  python -m src.run_tests --yes --vendors asana --setups different_providers --repeats 1
  python -m src.run_tests --rebuild results/<batch_id>   # redo the table after labels change; no model calls
  python -m src.run_tests --yes --vendors <v> --rulebook config/rulebooks/baseline_v0.1.yaml   # baseline B0 on a vendor

Definitions (plain arithmetic, set before results are read):
  A rule's sandbox verdict is "pass" only when the rule was met (buyer pass + a verified quote);
  otherwise it is the buyer's verdict, with "unverified" and an overruled "pass" counted as "fail".
  Accuracy:   share of vendor-rule verdicts that equal the hand label (pass / partial / fail).
  False pass: says pass where the label is partial or fail. The harmful direction.
  False fail: says fail where the label is pass. Wastes the marketer's time.
  Stability:  share of (vendor, setup, rule) groups whose verdict is the same in every repeat.
  Task success: the run finished and every agent reply was valid JSON.
"""

from __future__ import annotations

import argparse
import csv
import json
import statistics
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import yaml

from src.report import build_steps, held_count, step_count
from src.score import rule_met

ROOT = Path(__file__).resolve().parent.parent
SETUPS_DIR = ROOT / "config" / "test_settings"
LABELS = ROOT / "data" / "gold_labels.csv"
CALLS_PER_RULE = 2           # one seller and one buyer call per rule
TOKENS_PER_RULE = 16_400     # 82,000 tokens over 5 rules in the Asana runs on 2026-10-24
COLUMNS = ["Input", "Expected result", "Observed result", "Baseline result", "Consequence", "Revision",
           "list_cost_usd (Claude only)", "seconds", "review items"]


# ---------- inputs ----------

def test_vendors(only: list[str] | None = None) -> list[str]:
    from src.ingest import VENDORS_DIR

    folders = []
    for folder in sorted(VENDORS_DIR.iterdir()):
        meta_path = folder / "vendor.json"
        if meta_path.exists() and json.loads(meta_path.read_text()).get("role", "test") == "test":
            folders.append(folder.name)
    return [v for v in folders if not only or v in only]


def setups(only: list[str] | None = None) -> list[Path]:
    files = sorted(SETUPS_DIR.glob("*.yaml"))
    return [f for f in files if not only or f.stem in only]


def load_labels(path: Path | None = None) -> dict[tuple[str, str], str]:
    """{(vendor folder, rule_id): "pass" | "partial" | "fail"} from the hand-labeled CSV."""
    path = path or LABELS
    if not path.exists():
        return {}
    with path.open(newline="") as fh:
        return {(row["vendor"].strip(), row["rule_id"].strip()): row["label"].strip().lower()
                for row in csv.DictReader(fh) if row.get("label", "").strip()}


def baseline_results(vendor: str) -> dict[str, dict] | None:
    """The keyword checklist's {rule_id: {"result": "pass" | "fail", ...}}, or None until it is built."""
    from src import baseline

    check = getattr(baseline, "check_vendor", None)
    return check(vendor) if check else None


# ---------- per-case results ----------

def sandbox_verdicts(run: dict) -> dict[str, str | None]:
    out = {}
    for r in run["rounds"]:
        if r.get("verdict") is None:
            out[r["rule_id"]] = None
        elif rule_met(r):
            out[r["rule_id"]] = "pass"
        else:
            # A pass the quote checker overruled is an unsupported claim, like "unverified".
            out[r["rule_id"]] = "fail" if r["verdict"] in ("unverified", "pass") else r["verdict"]
    return out


def decision(rules: list[dict], verdicts: dict[str, str | None]) -> str:
    """The same decision rule as score.py, applied to any set of per-rule verdicts.
    A rule without a tier field (baseline v0.1) is a knockout when it is a must-have."""
    for number, rule in enumerate(rules, start=1):
        knockout = rule.get("knockout", rule["must_have"])
        if knockout and verdicts.get(rule["id"]) != "pass":
            return f"rejected at round {number} ({rule['id']})"
    gaps = [rule["id"] for rule in rules if rule["must_have"] and verdicts.get(rule["id"]) != "pass"]
    return f"shortlisted with gaps ({', '.join(gaps)})" if gaps else "shortlisted"


def compare(verdicts: dict[str, str | None], labels: dict[str, str]) -> dict:
    matched, false_pass, false_fail, compared = [], [], [], []
    for rule_id, label in labels.items():
        said = verdicts.get(rule_id)
        if said is None:
            continue
        compared.append(rule_id)
        if said == label:
            matched.append(rule_id)
        elif said == "pass":
            false_pass.append(rule_id)
        elif label == "pass" and said == "fail":
            false_fail.append(rule_id)
    return {"compared": compared, "matched": matched, "false_pass": false_pass, "false_fail": false_fail}


def consequence(run: dict, expected: str | None, observed: str, cmp: dict) -> str:
    if not run["complete"]:
        return "Task failed: an agent reply was missing or invalid, so the decision can't be trusted."
    if expected is None:
        return "No hand labels yet; can't judge."
    parts = ["Decision matches the labels." if expected == observed else "Decision differs from the labels."]
    if cmp["false_pass"]:
        parts.append(f"FALSE PASS on {', '.join(cmp['false_pass'])}: tells the marketer a gap doesn't exist.")
    if cmp["false_fail"]:
        parts.append(f"False fail on {', '.join(cmp['false_fail'])}: a fix for content that already exists.")
    return " ".join(parts)


def case_row(run: dict, setup: str, repeat: int, labels: dict, baseline: dict | None) -> dict:
    vendor, rules = run["vendor_folder"], run["rules"]
    verdicts = sandbox_verdicts(run)
    vendor_labels = {rule["id"]: labels[(vendor, rule["id"])] for rule in rules if (vendor, rule["id"]) in labels}
    complete_labels = len(vendor_labels) == len(rules)
    expected = decision(rules, vendor_labels) if complete_labels else None
    observed = decision(rules, verdicts) if run["complete"] else "incomplete run"
    cmp = compare(verdicts, vendor_labels)

    base_verdicts = {k: v["result"] for k, v in baseline.items()} if baseline else None
    base_cmp = compare(base_verdicts, vendor_labels) if base_verdicts else None
    costs = [c["list_cost_usd"] for r in run["rounds"] for role in ("seller", "buyer")
             if r.get(role) for c in r[role]["calls"] if c.get("list_cost_usd") is not None]
    gates = build_steps(run)
    review_items = run["scores"]["review_items"] + step_count(gates) + held_count(gates)

    return {
        "table": {
            "Input": f"{run['vendor']} · {setup} · repeat {repeat}",
            "Expected result": expected or "No hand labels yet",
            "Observed result": observed,
            "Baseline result": decision(rules, base_verdicts) if base_verdicts else "Baseline not built yet",
            "Consequence": consequence(run, expected, observed, cmp),
            "Revision": "",  # filled in by the team after reviewing the case
            "list_cost_usd (Claude only)": round(sum(costs), 4) if costs else "",
            "seconds": run["totals"]["wall_seconds"],
            "review items": review_items,
        },
        "detail": {
            "run_id": run["run_id"], "vendor": vendor, "setup": setup, "repeat": repeat,
            "complete": run["complete"], "verdicts": verdicts, "labels": vendor_labels,
            "sandbox": cmp, "baseline": base_cmp, "baseline_verdicts": base_verdicts,
            "input_tokens": run["totals"]["input_tokens"], "seconds": run["totals"]["wall_seconds"],
            "cost": round(sum(costs), 4) if costs else None, "review_items": review_items,
        },
    }


# ---------- metrics ----------

def _share(num: int, den: int) -> float | None:
    return round(num / den, 3) if den else None


def metrics(details: list[dict]) -> dict:
    def system(key: str) -> dict:
        rows = [d[key] for d in details if d[key]]
        compared = sum(len(c["compared"]) for c in rows)
        return {
            "compared_verdicts": compared,
            "accuracy": _share(sum(len(c["matched"]) for c in rows), compared),
            "false_passes": sum(len(c["false_pass"]) for c in rows),
            "false_fails": sum(len(c["false_fail"]) for c in rows),
        } if rows else {"note": "not available yet"}

    groups = defaultdict(list)
    for d in details:
        for rule_id, verdict in d["verdicts"].items():
            groups[(d["vendor"], d["setup"], rule_id)].append(verdict)
    repeated = {k: v for k, v in groups.items() if len(v) > 1}
    stable = sum(len(set(v)) == 1 for v in repeated.values())

    mean = lambda key: round(statistics.mean(d[key] for d in details), 2) if details else None
    costs = [d["cost"] for d in details if d["cost"] is not None]
    return {
        "cases": len(details),
        "task_success": _share(sum(d["complete"] for d in details), len(details)),
        "sandbox": system("sandbox"),
        "baseline": system("baseline"),
        "stability": {
            "groups_with_repeats": len(repeated),
            "share_unchanged": _share(stable, len(repeated)),
            "changed": [f"{v} / {s} / {r}: {dict(Counter(groups[(v, s, r)]))}"
                        for (v, s, r), vals in repeated.items() if len(set(vals)) > 1],
        },
        "mean_seconds_per_run": mean("seconds"),
        "mean_input_tokens_per_run": mean("input_tokens"),
        "mean_list_cost_usd_per_run": round(statistics.mean(costs), 4) if costs else None,
        "mean_review_items_per_run": mean("review_items"),
        "labels_status": "complete" if all(d["labels"] and len(d["labels"]) == len(d["verdicts"]) for d in details)
                         else "missing or partial: accuracy, false passes and expected results are incomplete",
        "notes": "Cost is a list-price estimate from Claude calls only; Codex reports none. "
                 "Not billed per call on subscription plans.",
    }


# ---------- batch ----------

def write_outputs(batch_dir: Path, entries: list[dict], labels: dict) -> dict:
    rows, details = [], []
    baselines: dict[str, dict | None] = {}
    for e in entries:
        run_path = Path(e["run_file"])
        run = json.loads((run_path if run_path.is_absolute() else ROOT / run_path).read_text())
        vendor = run["vendor_folder"]
        if vendor not in baselines:
            baselines[vendor] = baseline_results(vendor)
        out = case_row(run, e["setup"], e["repeat"], labels, baselines[vendor])
        rows.append(out["table"])
        details.append(out["detail"])

    with (batch_dir / "test_table.csv").open("w", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=COLUMNS)
        writer.writeheader()
        writer.writerows(rows)
    summary = metrics(details)
    (batch_dir / "metrics.json").write_text(json.dumps({"metrics": summary, "cases": details}, indent=1))
    return summary


def rules_per_case(vendor: str, setup: Path, rulebook: str | None = None) -> int:
    from src.ingest import load_vendor
    from src.rulebook import rules_for_vendor

    meta = load_vendor(vendor)["meta"]
    return len(rules_for_vendor(vendor, meta, yaml.safe_load(setup.read_text()), rulebook)["rules"])


def run_batch(vendors: list[str], setup_files: list[Path], repeats: int | None,
              results_dir: Path = ROOT / "results", runs_dir: Path = ROOT / "runs",
              rulebook: str | None = None) -> Path:
    from src.simulate import save_run, simulate

    batch_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    batch_dir = results_dir / batch_id
    batch_dir.mkdir(parents=True)
    entries = []
    for setup in setup_files:
        n = repeats or yaml.safe_load(setup.read_text()).get("repeats", 3)
        for vendor in vendors:
            for repeat in range(1, n + 1):
                print(f"[{len(entries) + 1}] {vendor} · {setup.stem} · repeat {repeat}", flush=True)
                path = save_run(simulate(vendor, setup, rulebook), runs_dir)
                entries.append({"vendor": vendor, "setup": setup.stem, "repeat": repeat,
                                "run_file": str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path)})
                # Saved after every case, so a stopped batch can still be tabled with --rebuild.
                (batch_dir / "runs.json").write_text(json.dumps(entries, indent=1))
    write_outputs(batch_dir, entries, load_labels())
    return batch_dir


def print_summary(batch_dir: Path) -> None:
    m = json.loads((batch_dir / "metrics.json").read_text())["metrics"]
    s, b = m["sandbox"], m["baseline"]
    print(f"\n{batch_dir.relative_to(ROOT) if batch_dir.is_relative_to(ROOT) else batch_dir}: {m['cases']} case(s)")
    print(f"  Task success:  {m['task_success']}")
    print(f"  Sandbox:       accuracy {s.get('accuracy')}  false passes {s.get('false_passes')}  false fails {s.get('false_fails')}")
    print(f"  Baseline:      " + (b["note"] if "note" in b else
          f"accuracy {b['accuracy']}  false passes {b['false_passes']}  false fails {b['false_fails']}"))
    print(f"  Stability:     {m['stability']['share_unchanged']} of {m['stability']['groups_with_repeats']} rule groups unchanged")
    print(f"  Per run:       {m['mean_seconds_per_run']} s, {m['mean_input_tokens_per_run']} tokens in, "
          f"{m['mean_review_items_per_run']} review items")
    print(f"  Labels:        {m['labels_status']}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the test cases and write the test table.")
    parser.add_argument("--vendors", nargs="*", help="vendor folders (default: every test vendor)")
    parser.add_argument("--setups", nargs="*", help="setup names in config/test_settings (default: all)")
    parser.add_argument("--repeats", type=int, help="override each setup's repeats")
    parser.add_argument("--yes", action="store_true", help="actually run; without it, only the plan is shown")
    parser.add_argument("--rebuild", help="redo the table and metrics for an existing batch folder; no model calls")
    parser.add_argument("--rulebook", help="run every case on this rulebook (default: picked per vendor)")
    args = parser.parse_args()

    if args.rebuild:
        batch_dir = Path(args.rebuild).resolve()
        write_outputs(batch_dir, json.loads((batch_dir / "runs.json").read_text()), load_labels())
        print_summary(batch_dir)
        return

    vendors, setup_files = test_vendors(args.vendors), setups(args.setups)
    cases = sum((args.repeats or yaml.safe_load(f.read_text()).get("repeats", 3)) * len(vendors) for f in setup_files)
    rule_runs = sum((args.repeats or yaml.safe_load(f.read_text()).get("repeats", 3)) * rules_per_case(v, f, args.rulebook)
                    for f in setup_files for v in vendors)
    print(f"Plan: {len(vendors)} vendor(s) {vendors} x {len(setup_files)} setup(s) "
          f"{[f.stem for f in setup_files]} = {cases} case(s), {rule_runs} rule rounds")
    print(f"About {rule_runs * CALLS_PER_RULE} model calls and {rule_runs * TOKENS_PER_RULE:,} input tokens of subscription use.")
    labels = load_labels()
    labeled = {v for v, _ in labels}
    print(f"Hand labels found for: {sorted(labeled & set(vendors)) or 'none'}. "
          f"Baseline: {'built' if _baseline_built() else 'not built yet'}.")
    if not args.yes:
        print("Nothing was run. Add --yes to run it.")
        return
    print_summary(run_batch(vendors, setup_files, args.repeats, rulebook=args.rulebook))


def _baseline_built() -> bool:
    from src import baseline

    return hasattr(baseline, "check_vendor")


if __name__ == "__main__":
    main()
