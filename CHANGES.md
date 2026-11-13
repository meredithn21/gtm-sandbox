# Changes: rules update for the next test round (branch `rules-update-nov13`, Nov 13 2026)

Sources: `docs/Vettro_Rulebook_v0.3_Regulated_Beachhead.docx` and `docs/Vettro_Phase2_Brief_v4.docx`. Scope: config, report text and test files. No engine logic, tiers, verdict logic or quote check changed. No model or CLI calls and no vendor runs were made.

## What changed

| File | Change |
|---|---|
| `config/rulebooks/regulated_v0.4_draft.yaml` (new) | Copy of v0.3 with: version `0.4-draft` (placeholder name); C3's period piece now reads "The audit period or report date. The period ends within 12 months before the capture date." (one piece, no duplicate); a `statuses` block with the rulebook's statuses plus **`not_retrieved`** (proposed), separate from `not_found` ("Not found in reviewed sources") and `not_collected`; a `test_plan` block with **fintech as the lead vertical**, healthcare second, and the run sets listed in that order. |
| `config/evaluation_thresholds.yaml` (new) | The proposed thresholds, `status: proposed`: agreement ≥ 90%, kappa ≥ 0.70, below 80% means LIMIT, false Met = 0, ≥ 80% identical across 3 runs, B2 within 5 points means simplify, ≤ 15 review minutes per rule. Nothing reads it yet. |
| `dashboard/app.js` | Evidence cards where the seller found nothing now say "Not found in reviewed sources." (was "The seller said this is not published on the vendor's pages."). |
| `data/test_cases.csv` (new) | Section 9.1 case set: G1–G5 golden, N1–N5 normal (vendors not named yet), E1–E8, X1–X6, baseline controls BC1–BC4 (Asana, Smartsheet, Teamwork.com, Adobe Workfront on baseline v0.1), and two proposed cases: X7 (invented certification: quote check fails, never Met) and X8 (audit paraphrase: TBD). monday.com is in no set. Observed and baseline columns say "fill". Named `test_cases.csv` because `src/run_tests.py` writes its own `test_table.csv` into each `results/<batch>/`. |
| `docs/failure_log_phase2.csv` (new) | Phase 2 failure log in the rulebook's Section 9.5 format. Entry 1: the Asana data-regions miss, category retrieval, run `20261024T193546Z_asana_75f352`, status Open. The older `docs/failure_log.md` (where it is entry 6) is unchanged. |
| `tests/test_rules_update_v04.py` (new) | 18 tests: the draft is valid, has the 20-rule library and knockouts C3, H1, F1; both run sets give 15 rules with and without intake; the engine loads the draft by path; fintech leads; C3 has no duplicate piece; at most 3 steps per rule; v0.3 matches `origin/main`; the statuses and wording; the thresholds; the test case table; the failure log. |
| `OPEN_DECISIONS.md` (new) | The rulebook and brief wording side by side for the open items below. |

**Tests:** 139 pass (121 before, plus 18 new). The brief's "92 unit tests" is out of date.

**Checked:** the draft loads for both run sets with 15 rules each, with and without two intake rules. Fintech: C1–C9, C10 (Required), F1, F2, C12, then C13 and F3 fill the intake slots when there is no intake. Healthcare: C1–C9, H1, H2, C12, C13, then H3 and C10. The changed evidence line shows on Smartsheet's Pricing card.

## What is untouched

- `config/rulebooks/regulated_v0.3.yaml` (byte-identical to main; a test checks this) and `baseline_v0.1.yaml`.
- The engine still loads v0.3 by default (`src/rulebook.py`: `REGULATED`, `METHODS`). The Methods page still reads v0.3. Use the draft with `--rulebook config/rulebooks/regulated_v0.4_draft.yaml`.
- `src/` (retrieval, agents, quote check, scoring, steps), tiers, verdict logic, run files, gold labels.
- Audit differences from the rulebook that were not in this change list: C4 piece 3 and its step say "how long data is kept" (rulebook: "what happens to data after the contract ends"); F1 step 3 wording; C10 has a `not_enough` line the rulebook lacks; no `pages` field on any rule; no Knockout-piece field; rule notes for C4, C6, C8 and F1 not carried over.

## Engine changes `not_retrieved` needs (listed, not made)

1. `src/retrieve.py`: log, per rule, which saved pages were searched and which pages the top passages came from.
2. A way to tell "on a collected page but not surfaced" from "not on any page": a per-piece search, a wider search used only for the check, or the human page check before release recording it.
3. `src/score.py` / `src/report.py`: assign a status per rule from the `statuses` block, and show no fix step for `not_retrieved` or `not_collected` (U3).
4. `not_collected`: compare each rule's page list (needs the missing `pages` field) with the saved pages.
5. `src/verify.py` calls the seller's "nothing found" reply `not_published`, and `src/agents.py` tells the buyer "fail = the vendor says it is not published". Both map to `not_found`; the wording there is engine text and was left alone.
6. `src/rulebook.py`: point `REGULATED` at the new file once the version number is confirmed.

## What is open

See `OPEN_DECISIONS.md`: the X8 expected result; E6 scope (and no fix step for format problems); whether C4 residency is a Knockout; how fintech I1–I2 questions are handled (no I1–I2 rules were added); the mini-score. Also: the X case IDs differ between the brief and this table, E8's input differs, the brief names different baseline controls, and the thresholds still need ratifying. Also noted, not fixed: `docs/rulebook_v0.3.md` says the run "gives up at the first knockout not met", but the code and the rulebook run every rule.
