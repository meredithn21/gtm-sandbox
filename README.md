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

## Dashboard (Vettro · Friction Report)

Rebuild the dashboard data from every saved run, then serve the folder and open http://localhost:8000:

```bash
python -m src.report
```

```bash
python -m http.server 8000 -d dashboard
```

Views:
- **Header:** the logo and tagline, then a pinned teal band with **Home · Get Started · Vettro Verdict · Methods** and **About** at the right. On phones the band has a Menu button, and tapping the logo also opens the menu.
- **Home** (the default page): hero, what the report tells you, how it works, plans and FAQ. Plan and call-to-action buttons go to **Get Started** (blank for now). Placeholder prices live in `PRICES` in `dashboard/app.js`. **Sample Report** opens a page with the Asana report as a PDF (`dashboard/sample/`).
- **Methods:** the gates of the regulated rulebook (Required, then Preferred), what the agent looks for in each, and what the ratings and verdicts mean. The card copy comes from each rule's `methods` block in `config/rulebooks/regulated_v0.4.yaml`.
- **Vettro Verdict** (the run report): Verdict and Ranking panels side by side (where this vendor ranks against the others: passes first, then required gates met, then rules met; ties share a rank), Requirements (rules grouped into Required and Preferred, in one fixed order), Insights (improvement steps and your plan), Evidence (every quote behind each result, checked against its cited page), and run details (collapsed). An "On this page" list sits in a left pane on desktop. Layout rules, and the items removed on purpose, are in `REPORT-LAYOUT.md`.
- **Generate Full Report** and **Customize Report** (pinned at the bottom of the left pane, which collapses with Hide): a PDF with every recommended step and every gate included (saved decisions are not changed), and a jump to Insights.
- **Your Plan** (inside Insights on Vettro Verdict): the steps added to the improvement plan, the skipped steps with their reasons, and **Generate Plan PDF**. Old `#plan` and `#evidence` links open Vettro Verdict.
- **Competition** (a section on Vettro Verdict, under Insights; there are no tabs): one row per vendor (its latest run) with a column per rule (under Required and Preferred group headers) and the result, sorted by rank (the same ranking as Vettro Verdict; the practice vendor last). The row for the vendor in the report you're viewing is highlighted in Mist and tagged "This Report".
- **Run history**: every saved run, newest first. Open it from **All runs** in the run switcher, right-aligned under the teal band on Vettro Verdict, which also lists the five most recent runs.
- **About** (right end of the teal band): placeholder page with the class, group and elevator pitch.

Insights has up to three improvement steps for each required gate that isn't met, one per missing part. Each gate's parts, keywords, and step text are in the rulebook the run used (`config/rulebooks/`); a part counts as present when a verified quote contains one of its keywords. Every other gate (met, or Preferred) is one row with its result chip and an Add to Plan button; added, it appears in the plan and PDF as one line with its name and chip. Each step starts as "To Review." The reviewer clicks **Add to Plan**, or **Skip** with a reason (already on the site, not a priority now, or can't change it). Clicking Skip shows the reasons and an optional note; **Skip Step** records it. Once every step has a decision, **Generate Plan PDF** opens the browser's print dialog for an improvement plan (choose Save as PDF); the PDF lists every added and skipped step with its reason and note. Decisions are saved in that browser only. (The review_log.json export button was removed; the export function is still in `dashboard/app.js` but not connected to any button.)

## Tests

```bash
python -m unittest discover tests
```

Includes fabricated quotes the checker must catch, and the harmful-error case end to end: a seller invents a certification, a fooled buyer passes it, and the vendor must still be rejected. These tests make no model calls.

## Live test (class demo)

The live test runs 1 to 3 rules for one saved vendor on demand, through the Anthropic and OpenAI APIs instead of the
CLIs. It is the same pipeline (`run_round()` in `src/simulate.py`), the same quote check and the same scoring, on saved
pages only: nothing browses the web or takes a URL. Page: `#live` (choose a vendor and rules; paste the keys in its
AI Settings panel, closed on load). It has no header link; old `#settings` links open the panel. Code: `api/live.py` (Vercel function), `src/live.py`, `config/settings.live.yaml`.

- **Turn it on:** set `LIVE_ENABLED=1` on the Vercel environment (Preview or Production) and redeploy. Without it,
  `/api/live` answers 503 and `#live` says live testing is switched off.
- **Keys:** open **AI Settings** on `#live`, paste them, then choose **Test & Connect**. They stay in that browser tab's memory only and go
  to the function in request headers (`X-Anthropic-Key`, `X-OpenAI-Key`, `X-Anthropic-Model`, `X-OpenAI-Model`). The
  function uses them for that request and does not store, log or return them. `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`,
  `ANTHROPIC_MODEL` and `OPENAI_MODEL` on Vercel are only a fallback. Model names are optional on the page: left
  blank, the function uses `ANTHROPIC_MODEL` / `OPENAI_MODEL` if set, else the defaults in `config/settings.live.yaml`
  (`claude-sonnet-5-5` seller, `gpt-6.2-sol` buyer). Use demo keys with a low spend limit.
- **Optional:** `LIVE_DEMO_CODE` (the page then asks for the code), `LIVE_MAX_RULES` (default 3), `LIVE_BUDGET_SECONDS`
  (default 50), `LIVE_VENDORS` (comma-separated allow list).
- **Switch it off:** remove `LIVE_ENABLED` and redeploy. Then delete the demo keys at both providers.
- **Run it locally** (serves `dashboard/` and routes `/api/live` to the same handler; 127.0.0.1 only):

```bash
LIVE_ENABLED=1 python -m tools.dev_live_server
```

Open http://127.0.0.1:8787/#live. Add `--fake` to rehearse with no model calls (stand-in seller and buyer; a key
containing "wrong" or a model name containing "bad" shows the error messages). Fake results are not evidence.

See `docs/live_demo_runbook.md` for the demo checklist.

## Configuration

- `config/settings.yaml`: which tool plays buyer and seller, rounds, passages per question, repeats
- `config/rulebooks/baseline_v0.1.yaml`: the original five rules (vendors with no `vertical`, and baseline B0)
- `config/rulebooks/regulated_v0.4.yaml`: the regulated rulebook (default), up to 15 rules per vendor (see `docs/rulebook_v0.3.md` and `CHANGES.md`); `regulated_v0.3.yaml` is the previous version
- `data/vendors/<vendor>/intake.yaml`: intake rules and not-applicable rules for a regulated vendor (template: `docs/intake_template.yaml`)

## Data status

No vendors are loaded. The next test set is ten U.S. financial-data integration vendors: MX, Akoya, Teller, Method, Quiltt, Pinwheel, Argyle, Atomic, Truv and Rutter. `data/collection_checklist.csv` lists the pages to collect for each, and which rules use them. Add each vendor as `data/vendors/<folder>/` with `pages/*.md` and a `vendor.json` (`"vertical": "fintech"`, each page's URL and `"types"`).

The October 2026 work-management vendors and their five runs are in `archive/2026-10-work-management/`; the unit tests still use their pages as fixtures.

See `docs/data_decision_table.md`.

## Known limits

See `docs/limitations.md`.
