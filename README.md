# AI-to-AI GTM Sandbox

A text-only simulator: a seller agent answers a buyer agent's rulebook questions from one vendor's public pages, code checks every quote, scoring is deterministic, and a static dashboard (Vettro) shows buyer-side Results: which vendor has proven it meets the buyer's rules, with a quote and a link for every answer.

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

## Test runs and the test table

Show the plan and its size (no model calls):

```bash
python -m src.run_tests
```

Run it. Each case is about 10 model calls; the full plan (4 test vendors x 2 setups x 3 repeats) is 24 cases:

```bash
python -m src.run_tests --yes
```

Smaller runs: `--vendors asana teamwork`, `--setups different_providers`, `--repeats 1`. Each batch goes in `results/<batch_id>/`: `test_table.csv` (Input | Expected result | Observed result | Baseline result | Consequence | Revision, plus cost, seconds, review items), `metrics.json` (task success, accuracy, false passes and fails, stability, cost, latency, review burden), and `runs.json`. The Revision column is for the team to fill in.

After hand labels or the baseline change, redo a batch's table without new model calls:

```bash
python -m src.run_tests --rebuild results/<batch_id>
```

Expected results come from `data/gold_labels.csv` (vendor column = folder name) through the same decision rule as the sandbox. The keyword baseline appears once `check_vendor` exists in `src/baseline.py`; its docstring describes the interface. Setups live in `config/test_settings/`; practice vendors are never included.

## Dashboard (Vettro: buyer-side demo)

Vettro answers a buyer's question: should we approve this vendor? It shows whether each vendor has proven, on its public pages, that it meets the buyer's rules. Vettro v1 (the seller-side Friction Report) is archived, read-only, in `Vettro_v1_CMO/`.

Rebuild the dashboard data from every saved run, then serve the folder and open http://localhost:8000:

```bash
python -m src.report
```

```bash
python -m http.server 8000 -d dashboard
```

Views:
- **Header and footer:** the logo and tagline, then a pinned teal band with **Home · Get Started · Results · Methods** and **About** at the right (a Menu button on phones). A teal footer band of the same height closes every page.
- **Home** (the default page): hero, what you get (including the plain-language summary for your team), how it works, Choose Your Plan (IT Service Firms, Regulated Firms, Smaller IT Teams) and FAQ. The plans and prices live in `PLANS` in `dashboard/app.js`. **Sample Memo** opens a sample Approval Memo PDF (`dashboard/sample/`).
- **Get Started** (front-end demo; nothing is sent or stored): 1 to 4 vendors, the standard requirements (the five gates) as locked rows, the buyer's own requirements (placeholder Preferred items to edit or remove, up to 10, each Required or Preferred) and the Industry-Specific checkboxes (HIPAA-compliant, FERPA-compliant). Kept in memory for the visit only, and used by Results.
- **Results:** the Verdict (the rule is `verdict_rule` in `config/buyer_manifest.yaml`: eligible only when every Required requirement is met, then ranked by Preferred, then Industry-Specific), the **Editable Summary for Your Team** with Copy and Reset, the ranking table (vendors across the top, requirements in Required, Preferred and Industry-Specific containers, a status chip in every cell), **Evidence** (vendor tabs and an accordion of every quote, with its source page and the buyer's note), **Questions for the Vendor** (an email-ready block per vendor with Copy buttons), and the **Approval Memo** export with per-vendor memo options (Full Details, Summary, Omit). Layout rules, and the items removed on purpose, are in `REPORT-LAYOUT.md`.
- **Methods:** the five gates (Required, then Preferred), what the agent looks for in each, and what the ratings mean; kept in step with `config/buyer_manifest.yaml`.
- **Run history**: every saved run, newest first, from **All Runs** in the run switcher (on Results). Opening a run puts it in its vendor's column on Results.
- **About:** placeholder page with the class, group and pitch.

Results use each vendor's latest complete run in `runs/`. The buyer's own requirements are not run by the engine yet, so they show as **TBD** and are never counted as met. To compare vendors, run the engine for more of the vendors in `data/vendors/`.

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
