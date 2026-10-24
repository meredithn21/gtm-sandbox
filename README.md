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
