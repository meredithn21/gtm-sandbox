# System Interaction Map and Data Flow

Status: draft for team review (Phase 2). Owner: Meredith (technical lead). Drafted from the code as of commit `d1ed4dc`.

This expands `docs/system_diagram.md`. It shows who and what touches the system, where a model is involved and where code decides, where data is stored, and where a person has to sign off.

## 1. Interaction map

```mermaid
flowchart TD
    subgraph People
        OP[Operator<br/>team member running the CLI]
        EL[Evaluation lead<br/>gold labels, keyword lists]
        MK[Marketer / CMO<br/>reads the report]
    end

    subgraph Sources["Data sources (public only)"]
        WEB[Vendor public pages<br/>pricing, trust, security, docs]
    end

    subgraph Collection["Collection (one-time per vendor)"]
        COL["curl + tools/html_to_text.py<br/>or browser copy, SHA-256 checked"]
        PAGES[("data/vendors/&lt;vendor&gt;/pages/*.md<br/>+ vendor.json")]
    end

    subgraph Engine["Simulation engine (src/, runs on the operator's machine)"]
        ING[ingest.py<br/>split pages into 40-160 word passages]
        RET[retrieve.py<br/>BM25 keyword search, top 3 passages]
        SEL{{Seller agent<br/>Claude via Claude Code CLI<br/>no tools, empty folder}}
        CHK[verify.py<br/>quote check, exact match]
        BUY{{Buyer agent<br/>Codex CLI, read-only sandbox,<br/>empty folder}}
        SCO[score.py<br/>rule met = buyer pass AND a verified quote]
        REP[report.py<br/>fixed-text improvement steps]
    end

    subgraph Rulebook
        MAN[("config/buyer_manifest.yaml<br/>5 gates, parts, keywords, step text")]
        SET[("config/settings.yaml<br/>providers, top_k, rounds, repeats")]
    end

    subgraph Storage
        RUNS[("runs/*.json<br/>full transcript, quotes, scores, cost")]
        DASHDATA[("dashboard/data/<br/>index.json + run copies")]
        RES[("results/&lt;batch&gt;/<br/>test_table.csv, metrics.json")]
        GOLD[("data/gold_labels.csv")]
    end

    subgraph Frontend["Static site on Vercel (dashboard/ only, no backend)"]
        SITE[Friction Report<br/>verdict, gates, evidence, competition]
        LS[("Browser localStorage<br/>gtm-sandbox-reviews")]
        PDF[Plan PDF / Full Report PDF<br/>browser print]
    end

    WEB --> COL --> PAGES
    OP -- "python -m src.simulate &lt;vendor&gt;" --> ING
    PAGES --> ING --> RET
    MAN --> RET
    MAN --> BUY
    SET --> SEL
    SET --> BUY
    RET -- "3 passages + question" --> SEL
    SEL -- "answer + quotes (JSON)" --> CHK
    SEL -- "answer + quotes (JSON)" --> BUY
    PAGES --> CHK
    CHK --> SCO
    BUY -- "verdict + reason (JSON)" --> SCO
    SCO --> REP
    MAN --> REP
    REP --> RUNS
    RUNS -- "python -m src.report" --> DASHDATA --> SITE
    MK --> SITE
    SITE -- "Add to Plan / Skip + reason" --> LS
    LS --> PDF
    EL --> GOLD
    OP -- "python -m src.run_tests --yes" --> RES
    RUNS --> RES
    GOLD --> RES
```

## 2. Components

| Component | What it is | Model or code | Notes |
|---|---|---|---|
| Collection | Saves each vendor's public pages as text | Code plus a person | curl and `tools/html_to_text.py` where possible. Adobe and monday.com pages were copied from a browser and hash-checked to be word for word. Each page's URL, method and cuts are in `vendor.json`. |
| Ingest | Splits pages into passages of about 40 to 160 words at headings | Code | Passages never cross page boundaries. |
| Retrieval | Ranks passages for each question with BM25 keyword search | Code | Query is the question plus the rule's evidence standard. Only the top 3 passages go to the seller (`top_k: 3`). |
| Seller agent | Answers the buyer's question using only the 3 passages, with exact quotes and their page | Model: Claude through `claude -p` | Run with no file, shell or web tools, no saved session, in an empty temporary folder, so it cannot see the repo or the gold labels. Must reply in strict JSON; one retry if the JSON is invalid. |
| Quote check | Confirms each quote appears on the page it cites | Code | Ignores case, extra spaces, and curly vs straight quotes and dashes. Nothing looser. |
| Buyer agent | Judges the seller's reply against the evidence standard: pass, partial, fail or unverified | Model: Codex through `codex exec` | Read-only sandbox in an empty temporary folder. Codex does not report which model it used, so run files show "tool default (not reported)". |
| Scoring | Decides whether each rule is met and whether the vendor is shortlisted | Code | A rule is met only if the buyer says pass AND at least one quote is verified. Shortlisted only if every Required gate is met. |
| Improvement steps | Lists what is missing for each unmet Required gate | Code | A part is present when a verified quote contains one of its keywords. Step text is fixed in the rulebook. No model writes advice. |
| Test runner | Runs every test vendor x setup x repeat and computes accuracy, false passes and fails, stability, cost and time | Code | Compares against `data/gold_labels.csv` and the keyword baseline. |
| Friction Report site | Shows the results | Static HTML/JS | No backend, no API calls, no analytics. Reads `dashboard/data/` files. The Get Started form is a front-end demo: nothing is sent or stored. |

## 3. Permissions

| Actor | Can | Cannot |
|---|---|---|
| Seller agent | Read the 3 passages in its prompt; return JSON | Use tools, browse the web, read files, see other passages, see gold labels |
| Buyer agent | Read the rule, the evidence standard and the seller's reply; return JSON | Read the vendor pages directly, see gold labels, change scores |
| Code (verify, score, report) | Decide pass or fail, ranking, and improvement steps | Call a model |
| Operator | Run simulations and test batches, regenerate dashboard data | Change gold labels after results are read (rule from `src/baseline.py`) |
| Evaluation lead | Write gold labels and keyword lists; tune the baseline on the practice vendor only | Tune on test vendors |
| Marketer (site visitor) | Read the report, add or skip steps, print a PDF | Trigger a run, change data, send anything to the team |

API keys: none. Both models run on subscription sign-ins on the operator's machine. `.env` is git-ignored; `.env.example` holds empty placeholders only.

## 4. Human checkpoints

1. **Page collection.** A person confirms each saved page matches the live page (hash check for browser copies) and records cuts in `vendor.json`.
2. **Gold labels.** The evaluation lead labels each vendor and gate by hand, before test results are read.
3. **Baseline freeze.** Keyword patterns are tuned on monday.com only, then frozen with a date.
4. **Marketer review.** Every improvement step starts as "To Review". The marketer adds it to the plan or skips it with a reason. The Plan PDF cannot be generated until every step has a decision.
5. **Release review (proposed).** A team member reviews a run before it is shown to any outside person (see `docs/responsible_deployment_map.md`).

## 5. Outputs

- Run file (`runs/<run_id>.json`): every passage, reply, quote check, verdict, score, step and token count.
- Friction Report: verdict, deciding rule, five gates, evidence quotes, improvement steps, competition table.
- Plan PDF and Full Report PDF, printed by the browser.
- Test batch: `test_table.csv` and `metrics.json`.

## 6. Feedback loops

| Loop | Today | Gap |
|---|---|---|
| Failures to fixes | Problems found in runs are written into `docs/limitations.md` and `docs/failure_log.md`, then fixed in code or the rulebook | Working |
| Gold labels to metrics | `run_tests.py` compares verdicts to labels | Gold labels file is empty; no batch run yet |
| Marketer skips to rulebook | Skip reasons ("already on the site", "can't change it") are saved in the marketer's browser | They never reach the team. The export function exists in `app.js` but is not wired to a button. A skip reason of "already on the site" is the clearest signal of a false finding. |

## 7. Data flow, step by step

| # | Stage | Input | Process | Output | Stored in | Model involved |
|---|---|---|---|---|---|---|
| 1 | Collect | Public URL | curl + text extraction, or browser copy with hash check | Page text (.md) | `data/vendors/<vendor>/pages/` | No |
| 2 | Split | Page text | Split at headings, merge short sections | Passages | Memory | No |
| 3 | Retrieve | Question + evidence standard | BM25 ranking | Top 3 passages | Run file | No |
| 4 | Answer | 3 passages + question | Seller writes answer with exact quotes | Seller JSON | Run file | Yes (Claude) |
| 5 | Verify | Seller quotes + full page text | Exact-match check | Verified / not verified per quote | Run file | No |
| 6 | Judge | Seller JSON + evidence standard | Buyer assigns verdict and reason | Buyer JSON | Run file | Yes (Codex) |
| 7 | Score | Verdicts + quote checks | Fixed rules | Met / not met, decision, coverage | Run file | No |
| 8 | Steps | Verified quotes + rulebook parts | Keyword match on parts | Fixed-text steps | Run file | No |
| 9 | Publish | All run files | `python -m src.report` | Dashboard data | `dashboard/data/` (deployed to Vercel) | No |
| 10 | Review | Report in browser | Marketer adds or skips steps | Decisions, Plan PDF | Marketer's browser only | No |

Text sent to a model leaves the operator's machine and goes to Anthropic (Claude Code) or OpenAI (Codex) under the terms of the subscription plan used. Today that text is public vendor page content only.

## 8. What changes at scale

- Collection becomes an automated crawler, which raises robots.txt, terms-of-service and JavaScript-rendering questions (see the data ledger).
- The CLIs are replaced by the Anthropic and OpenAI APIs (`anthropic_api` and `openai_api` are reserved in `src/llm.py`). That allows temperature control and pinned model versions, and requires key management.
- The Get Started form needs a backend and a job queue: one vendor takes about 61 to 70 seconds and 10 model calls in the saved runs.
- Customer runs move to `runs/private/` (already git-ignored) instead of the public repo.
