# Changes: rules update for the next test round (branch `rules-update-nov13`, Nov 13 2026)

Sources: `docs/Vettro_Rulebook_v0.3_Regulated_Beachhead.docx` and `docs/Vettro_Phase2_Brief_v4.docx`. No model or CLI calls and no vendor runs were made. Tiers, verdict logic, the decision and the quote check are unchanged.

## Pass 1: config, report text and test files

| File | Change |
|---|---|
| `config/rulebooks/regulated_v0.4_draft.yaml` (new) | Copy of v0.3 with: version `0.4-draft` (placeholder name); C3's period piece reads "The audit period or report date. The period ends within 12 months before the capture date." (one piece, no duplicate); a `statuses` block with the rulebook's statuses plus **`not_retrieved`** (proposed), separate from `not_found` ("Not found in reviewed sources") and `not_collected`; a `test_plan` block with **fintech as the lead vertical**, healthcare second. |
| `config/evaluation_thresholds.yaml` (new) | The proposed thresholds, `status: proposed`: agreement ≥ 90%, kappa ≥ 0.70, below 80% means LIMIT, false Met = 0, ≥ 80% identical across 3 runs, B2 within 5 points means simplify, ≤ 15 review minutes per rule. Nothing reads it yet. |
| `data/test_cases.csv` (new) | Section 9.1 case set: G1–G5, N1–N5 (vendors not named yet), E1–E8, X1–X6, baseline controls BC1–BC4 (Asana, Smartsheet, Teamwork.com, Adobe Workfront on baseline v0.1), and proposed X7 (invented certification: never Met) and X8 (audit paraphrase: TBD). monday.com is in no set. Observed and baseline say "fill". Not named `test_table.csv` because `src/run_tests.py` writes one per batch. |
| `docs/failure_log_phase2.csv` (new) | Section 9.5 format. Entry 1: the Asana data-regions miss, category retrieval. `docs/failure_log.md` is unchanged. |
| `OPEN_DECISIONS.md` (new) | Rulebook and brief wording side by side for the open items. |

## Pass 2: the three follow-ups

### 1. Rule text now matches the rulebook (draft YAML)

- C4: piece 3 and its step say "what happens to (their) data after the contract ends"; the piece adds that a missing retention period does not make it Not met. The evidence line (also used as the search query) says the same.
- F1 step 3: "State the date of your most recent PCI DSS validation."
- C10: the `not_enough` line the rulebook doesn't have is removed.
- Every rule has `pages`: ids from a new `collection_list` (rulebook Section 7); the status page is context only.
- C3, H1 and F1 name their `knockout_part` (named_audit, baa_offered, pci_scope). Recorded only: scoring still disqualifies on the whole rule, as before.
- `tier_note` on C9, C10, C12, F1, F2, and `notes` on C4, C6, C8, C10, C12, F1 (the rulebook's open questions and notes). Neither is sent to the agents.
- Not changed: the Methods page copy for C4 still says "how long it's kept" (marketing wording).

### 2. Statuses in the engine (`src/status.py`, new)

- Each report row now has `status`, `status_label`, `retrieval_gaps` and `uncollected_pages`. Statuses: met, gated, partial, not_met, not_retrieved, not_collected, not_found. A status never changes the verdict or the decision.
- **not_retrieved:** a missing part whose keywords appear in a passage the seller was *not* given. On an unmet required gate, that part's step goes in `held_steps` (with the passages) instead of `steps`, so the report doesn't tell a vendor to publish what it may already publish (U3). Held steps count toward the review burden.
- **not_collected:** only when the vendor's `vendor.json` tags each page with `"types"` from the collection list. The current five vendors aren't tagged, so they are never marked Not collected. Tag new vendors' pages.
- **not_found:** the seller found nothing and neither of the above applies.
- `src/simulate.py` logs per round the pages searched and the pages the seller's passages came from. `src/run_tests.py` counts held steps as review items.
- Dashboard: the evidence card says why there are no quotes (Not retrieved / Not collected / "Not found in reviewed sources."); Insights adds a line under a gate when steps are held: "1 step held for a page check: the evidence may already be on a collected page the seller wasn't given." `dashboard/data/` is rebuilt.
- **Effect on the saved runs** (decisions unchanged): Asana's regions step is held on both runs (the failure-log case). Also held: Teamwork's regions ("hosted within") and security report access; Smartsheet's report access and all three pricing steps (Pricing is now not_retrieved; its prices are garbled, failure log entry 7); Workfront's regions and team-fit pricing. When every step of a gate is held, the gate shows as a row with its chip, the held note and Add to Plan, with no Fix First tag.
- Limit: keywords are a hint, not proof. Broad keywords ("team", "report", "region") can hold a step for a real gap; the page check before release is what settles it, and that check is still a manual, proposed step.

### 3. The draft is the default regulated rulebook

- `src/rulebook.py`: `REGULATED` (and so `METHODS`) is `regulated_v0.4_draft.yaml`. Rename the file when the version number is confirmed and update that one line. v0.3 is unchanged and still usable with `--rulebook config/rulebooks/regulated_v0.3.yaml`.
- The five saved runs used baseline v0.1, so their results don't depend on this. The Methods page copy is the same in both files.
- `CLAUDE.md`, `README.md` and `REPORT-LAYOUT.md` now name the draft.

**Tests:** 150 pass (121 before this branch). New: `tests/test_rules_update_v04.py` (draft file, statuses, thresholds, test cases, failure log, rule text, pages, knockout piece, default rulebook) and `tests/test_status.py` (each status, retrieval gaps, held steps, and the Asana regions miss on the saved run).

## Pass 3: archive the old vendors; the new vendor list

- **Archived** to `archive/2026-10-work-management/` (moved, nothing deleted): the five runs from `runs/` and the vendor folders for Asana, Smartsheet, Teamwork.com, Adobe Workfront and monday.com from `data/vendors/`. `dashboard/data/` is rebuilt: 0 runs, 0 vendors. The report and Run History say "No runs yet"; Methods is unchanged.
- `data/test_cases.csv`: BC1–BC4 removed. OPEN_DECISIONS.md now asks what replaces them, and how the ten new vendors split into golden and normal.
- Tests that used the archived pages as fixtures (quote check, harmful-error case, test runner, the Asana retrieval miss) read them from the archive through `tests/archive.py`. The rest of the code never reads the archive.
- `data/collection_checklist.csv` (new): 14 page types for each of MX, Akoya, Teller, Method, Quiltt, Pinwheel, Argyle, Atomic, Truv and Rutter (140 rows), with the fintech rules each page feeds. Each homepage URL was checked on Nov 13 (HTTP 200, page title names the company; Atomic's title isn't in its HTML). All other URLs are blank, to be found and collected.
- Still mention the old vendors: the Sample Report PDF and its page (Asana), history docs (`docs/failure_log*.md`, `limitations.md`, `ai_use_record.md`, `data_decision_table.md`, `system_interaction_map.md`), the failure log entry, and vendor names used as made-up data in `tests/test_dashboard_helpers.py`.

## Pass 4: knockout scoring on the Knockout piece (verdict logic change, approved Nov 13)

- `src/score.py`: a knockout rule now disqualifies only when its **Knockout piece** isn't Met (rulebook Section 2). The piece is Met when the rule is met, or when the buyer said pass or partial, the evidence isn't gated, and a verified quote contains one of the piece's knockout keywords. A knockout missing only its other pieces is a gap ("Shortlisted with gaps"). Rules without `knockout_part`, and baseline v0.1 runs, score exactly as before.
- Draft rulebook: `knockout_keywords` on C3 (`type ii`, `type 2`, `iso 27001`, `iso/iec 27001`: a SOC 2 Type I alone doesn't meet it) and F1 (`service provider`, `level 1`, `level 2`: "PCI compliant" alone doesn't). H1 uses its `baa_offered` keywords.
- Gated: following the rulebook literally, a gated knockout that isn't fully met counts its Knockout piece as not Met.
- `src/report.py` rescores saved runs with the current rulebook's knockout fields (agents' verdicts and quotes unchanged); report rows carry `knockout_piece_met`, and `gaps` and `disqualifications` follow the new rule. `src/simulate.py` passes the rules to scoring.
- Dashboard: the deciding rule is the first knockout whose Knockout piece isn't met; the "Passes With Gaps" sentence lists the scored gaps, knockouts included. Methods copy: the Dealbreaker line and the verdict table now say "key evidence".
- Not changed: `src/run_tests.py`'s `decision()` still works on per-rule labels (pass/partial/fail) and treats a partial knockout as a rejection, because labels don't record the Knockout piece. Add a Knockout-piece column to the gold labels if the test table should match.

**First runs on the regulated rulebook (normal five, Nov 13, one run each, 150 model calls, 147/147 quotes verified):**

| Vendor | Before | After |
|---|---|---|
| Argyle | Rejected at C3 | Shortlisted with gaps (SOC 2 Type II named; PCI DSS SAQ D service provider) |
| MX | Rejected at C3 | Rejected at F1 (PCI DSS named without services or level; buyer: unverified) |
| Teller | Rejected at C3 | Rejected at F1 (PCI DSS not published) |
| Quiltt | Rejected at C3 | Rejected at C3 (SOC 2 Type II named but the report is gated and no period is given) |
| Method | Rejected at C3 | Rejected at C3 (no audit found; status Not retrieved) |

These are pipeline checks on the normal set, not accuracy results: nothing is labeled yet, and the buyer model is still the tool default.

## Pass 5: version v0.4, frozen (Nov 13)

- `regulated_v0.4_draft.yaml` is renamed `regulated_v0.4.yaml`, with `version: "0.4"` and `frozen: "2026-11-13"`. The rules are unchanged; only the header, version and freeze date differ.
- Frozen means: no edits. A change goes in a new file (v0.5). `tests/test_rules_update_v04.py` checks the file's SHA-256, so an edit fails the tests.
- The five runs saved before the freeze keep recording version `0.4-draft` and the old path. `src/rulebook.py` maps that path to the renamed file (`RENAMED`), so the dashboard reads their rules from v0.4 and compares them with later v0.4 runs.
- `data/test_cases.csv`, `CLAUDE.md`, `README.md` and `REPORT-LAYOUT.md` name `regulated_v0.4.yaml`.

## Pass 6: site copy, prices and recorded decisions (branch `fix/site-copy-pricing-and-decisions`, Dec 2)

So the site, the Phase 2 brief (v6) and the final deck say the same thing.

- **Home, Get Started and About copy** (`dashboard/app.js`): the promise follows brief v6, Section 1: buyers in regulated markets use AI tools to research vendors and must confirm specific facts; Vettro shows what a buyer's AI can confirm from public pages. Removed the claim that buyers "send AI agents to screen vendors before anyone talks to sales". "Five gates, three Required and two Preferred" is now "15 rules" (every saved run checks 15; the Required count varies by vendor, so the copy gives none). The verdict tile names all three verdicts. Methods: "It's not an audit" is now "It's not a security audit", since the paid offer is an audit of public evidence.
- **Prices** (`PRICES` in `dashboard/app.js`, the one place they live): pricing model v2 as used in brief v6 and the deck. Tailored Friction Audit $5,000 one time (intake call, a person reviews every verdict); Monitoring $1,000 a month, with a $500 founding rate for the first year for the first 20 subscribers. Plan and button names follow ("Book My Audit", "Start Monitoring"; the Get Started badge says "Monitoring Plan"). Still no checkout or sign-up.
- **Thresholds ratified** (`config/evaluation_thresholds.yaml`): `status: ratified`, `ratified_on: 2026-11-15`, as recorded in brief v6, Section 4. Values unchanged.
- **X8 decided** (`data/test_cases.csv`): C3 Not met, vendor Disqualified (Knockout piece absent), same case as X4. `OPEN_DECISIONS.md` records this and the other Nov 15 decisions (baseline controls, E8, E6).
- **Tests**: `tests/test_rules_update_v04.py` now checks the ratified thresholds and the decided X8 (it checked the proposed and TBD states before). 159 tests pass.
- **Evidence folder**: `docs/Vettro_Phase2_Brief_v6.pdf` and `.docx` added; `docs/README.md` lists each record the brief cites and marks the three still missing (stakeholder log, a pricing model that matches brief v6, member contributions).
- Not changed: scoring, quote verification, step rules, run data, the tagline "Get shortlisted by AI buyers." (set in `REPORT-LAYOUT.md`, section 2).

## Pass 7: remaining brief v6 copy (branch `fix/brief-v6-remaining-copy`, Dec 2)

Copy only, plus the Get Started request flow; no scoring, quote check, step rules, run data or layout structure changed. Source: `docs/Vettro_Phase2_Brief_v6.pdf`.

- **Overclaims:** "drops you / off the shortlist" now reads "may leave the vendor off the list" (gate flag, Methods bullet, Home tile, verdict table). Not Met now reads "Not found on the pages checked". The hero note covers only Met or Partial findings with verified quotes. The tagline is now "Can your buyer's AI confirm what your site claims?"
- **Labels:** Vettro Verdict shows an "Example Run" tag and two small notes (unvalidated prototype; vendor pages are public text used for coursework). Neither prints. The Sample Report says it ran on placeholder rules (Asana), not the current rulebook.
- **Home:** How It Works describes the seller and buyer AIs (different model families) and the exact-match quote check. New tile: the pre-release review is proposed, not yet in place. One audience line under the hero.
- **Methods:**
  - The rulebook has 20 rules and the fintech set is 15; healthcare rules are written but not yet run.
  - Rulebook notes such as "Required for fintech vendors." show under the gate name.
  - A note under the ratings table covers held fixes.
- **Get Started and CTAs:**
  - The submit button is now "Request My Free Mini-Score".
  - The help line and What Happens Next say the mini-score runs with no human review (brief v6), and shows the count of gaps and one example.
  - The $5,000 card says "Pilot price, not yet validated."
  - Monitoring is now "Join the Monitoring Waitlist", marked "Future enhancement, coming soon."
  - Still no network requests.
- **About:** the team, Prof. Mike Tadesse and the roles; What Is Not Real; a data note (only public page text goes to Anthropic and OpenAI; nothing is sent to buyers).
- **Docs and evidence:** REPORT-LAYOUT.md updated. Before and after shots of six pages at 1440 and 390 px are in `docs/brief-v6-copy/`.
- **Left for a decision:**
  - Monitoring stays in the demo (the "Monitoring Plan" badge, the waitlist card and the FAQ) but will not be built.

## Pass 8: Vendor Report PDF and the Vettro Verdict name (branch `feat/vendor-report-pdf`, Dec 2)

- "Friction Findings" is renamed "Vettro Verdict" everywhere in the site and docs (nav, page title, tab title "Vettro Verdict", Get Started's ready button, comments, REPORT-LAYOUT.md, README.md).
- The Full Report PDF is now the Vendor Report ("{Vendor} Report", file "Vettro Report on {Vendor} {YYYY-MM-DD}"), with Summary, Verdict and Details sections, 4-across tiles in ID order with an ID-prefix legend and links to the detail cards, gray panels with accent lines (BRAND.md PDF exception), a verdict banner without counts, cards sorted Not Met then Partial with "Buyer's Note" / "Ask the Vendor" labels, Details on a new page, and a running footer with "Page X of Y". The Improvement Plan PDF shares the template. Details in REPORT-LAYOUT.md 3b.

## Still not done

- Search once per evidence piece (the stronger retrieval fix); the live-page check before release; a rerun of Asana.
- Gold labels have no Knockout-piece column, so `run_tests.py` expected results still treat a partial knockout as a rejection.
- `src/verify.py` still calls the seller's empty reply `not_published` and `src/agents.py` still tells the buyer "fail = the vendor says it is not published"; the status layer maps both to `not_found`.
- `docs/rulebook_v0.3.md` says the run "gives up at the first knockout not met"; the code and the rulebook run every rule.

## What is open

See `OPEN_DECISIONS.md`: E6 scope (and no fix step for format problems); whether C4 residency is a Knockout; how fintech I1–I2 questions are handled (no I1–I2 rules were added); the mini-score; the X case IDs, E8 input and baseline controls that differ in the brief. (Decided: v0.4 frozen Nov 13; X8, thresholds and baseline controls on Nov 15.)
