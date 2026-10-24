# AI-to-AI GTM Sandbox

A text-only simulator: a seller agent answers a buyer agent's rulebook questions from one vendor's public pages, code checks every quote, scoring is deterministic, and a static dashboard shows the Friction Report.

## Setup

Needs Python 3.11+, plus the Claude Code and Codex CLIs installed and signed in (subscription plans; no API keys yet).

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Check both models answer:

```bash
python -m src.llm
```

## Run one simulation

```bash
python -m src.simulate asana
```

Runs one round per rule (buyer asks, seller answers from the top 3 passages, buyer judges), prints a summary, and saves the full run to `runs/`. Every seller quote is checked against its cited page in code, and a must-have counts only if the buyer passes it and at least one quote is verified.

Recheck the quotes in a saved run:

```bash
python -m src.verify runs/<run_id>.json
```

Score a saved run (coverage, gave-up round, decision):

```bash
python -m src.score runs/<run_id>.json
```

## Dashboard (Friction Report)

Rebuild the dashboard data from every saved run, then serve the folder and open http://localhost:8000:

```bash
python -m src.report
```

```bash
python -m http.server 8000 -d dashboard
```

Two views:
- **Run report**: banner, verdict, disqualification log, information density, rule table (every quote marked verified or not), content brief, transcript, run details.
- **Compare vendors**: the latest run for each vendor against the same rulebook, side by side.

The content brief has one recommended fix per unmet rule, written from a fixed template and the rule's evidence standard. Each starts as "Draft, needs marketer approval." The reviewer clicks Approve, Reject, or Edit, with an optional note. Decisions are saved in that browser only; **Export review_log.json** downloads them, and the exported file goes in the evidence folder as the human-review record.

## Tests

```bash
python -m unittest discover tests
```

Includes fabricated quotes the checker must catch, and the harmful-error case end to end: a seller invents a certification, a fooled buyer passes it, and the vendor must still be rejected. These tests make no model calls.

## Configuration

- `config/settings.yaml`: which tool plays buyer and seller, rounds, passages per question, repeats
- `config/buyer_manifest.yaml`: the buyer rulebook (placeholder rules for now)

## Data status

Five real vendors, all public pages collected 2026-10-24. Each folder's `vendor.json` records URLs, collection method, and what was cut.

| Vendor | Role |
|---|---|
| Asana | Test (the client in the product story) |
| Teamwork.com, Smartsheet, Adobe Workfront | Test (Asana's competitors, same rulebook) |
| monday.com | Practice: used only to tune the keyword baseline, never in scored tests |

See `docs/data_decision_table.md`.

## Known limits

See `docs/limitations.md`.
