# Vettro rulebook v0.5: change log

Draft, Dec 6 2026. File: `config/rulebooks/regulated_v0.5.yaml`. Branch `rulebook-v0.5`. v0.4 stays frozen and unchanged; every Nov 13 run and any label made against it stays on v0.4.

## Why v0.5

Under v0.4 a rule was Met only when the AI buyer said pass **and** every checklist piece had a verified quote. In the Nov 13 fintech runs that gave 4 Met out of 150 rule results. "Required Met" showed 0 or 1 for every vendor, so it could not explain why Truv (0 of 11) passed with gaps and Teller (0 of 11) did not. The real decider, whether a Knockout was cleared, did not appear on the run history screen at all. Two Knockouts (C3, F1) were also cleared by a single keyword anywhere in a quote, so "our service providers" in a privacy policy could clear PCI.

## Decided changes

### 1. Met has a reasonable evidence bar (new `met_standard` on every rule)

A rule is Met when the buyer rates **pass or partial**, every **core** piece has a verified quote, and at least **min_pieces** pieces have one. Missing supporting pieces still produce fix steps.

| Rule | Core piece(s) | Pieces needed | What no longer blocks Met |
|---|---|---|---|
| C1 Vertical fit | Serves the vertical | 2 of 3 | One of use cases or organization types |
| C2 In-vertical proof | Named customers | 2 of 3 | Regulatory handling (checklist already says "where stated") |
| C3 Security audit | Named audit | 2 of 3 | One of period or report access |
| C4 Data handling | Regions | 2 of 3 | One of export or deletion |
| C5 Encryption | In transit, at rest | 2 of 3 | Key management |
| C6 Access and logging | none | 2 of 3 | Any one of SSO, MFA, roles and logs |
| C7 Subprocessors | Subprocessor list | 1 of 2 | Change notice |
| C8 Incident notification | Notification commitment | 2 of 3 | One of process or security contact |
| C9 AI and customer data | Training-use statement | 2 of 3 | One of providers or controls |
| C10 Backup and recovery | Backups | 2 of 3 | Recovery targets (RTO, RPO) |
| F1 PCI DSS | Services and level | 2 of 3 | One of AOC access or validation date |
| F2 SOC 1 Type II | SOC 1 named | 1 of 2 | Report access |
| H1 BAA | BAA offered | 2 of 3 | One of plans or how to request |
| H2 HIPAA scope | Eligible scope | 1 of 2 | Customer configuration |
| H3 HITRUST, F3 | as listed in the file | | Preferred; only used if intake raises the tier |
| C11 to C14 | no parts defined | | Unchanged: buyer pass plus one verified quote |

Safeguards that keep the bar honest:
- **Buyer says fail but the evidence meets the bar:** Partial, flagged `review_buyer_fail`. A person reads the quotes and decides. Code never upgrades a fail to Met on its own.
- **Buyer says pass but a core piece is missing:** Partial, flagged `review_buyer_pass` (same as v0.4).
- **Stale dates:** a stated audit period, PCI validation, SOC 1 period or HITRUST date that ended more than 12 months before capture does not count, and caps the rule at Partial.

### 2. Partial earns half credit; scores replace raw counts

`required_score = (Met + 0.5 x Partial + 0.5 x Gated) / applicable Knockout and Required rules`. Not retrieved, Not collected and Not applicable are left out of the denominator because they are our gaps, not the vendor's. Ranking is now verdict, then share of Knockouts cleared, then required_score, then preferred_score. Raw "Rules Met" is dropped from ranking because vendors are tested on different Preferred fill rules (Akoya's second Met was C14, which only Akoya was tested on).

### 3. "Passes" is reachable

| Verdict | v0.4 | v0.5 |
|---|---|---|
| Passes | Every Knockout and Required rule Met | Every Knockout cleared and Met, no Required rule Not met or Not found, required_score at least 75% (placeholder) |
| Passes With Gaps | Knockouts cleared, anything else missing | Knockouts cleared, Passes not reached |
| Does Not Pass | A Knockout piece not Met | A Knockout not cleared (tighter test, see 4) |
| Pending review | Knockout Not collected or awaiting review | Same, plus Knockout Not retrieved |

Every verdict now names the rule that decided it (`decided_by`). No new way to disqualify was added: Assumption A2 (buyers stop on a few dealbreakers and follow up on the rest) still holds.

### 4. Knockout tests need the right words in the same quote

`knockout_keywords` is replaced by `knockout_match`:
- **C3:** ("SOC 2" and "Type II/Type 2") or "ISO 27001", in one quote. "Type 2" on its own and SOC 2 Type I no longer clear it.
- **F1:** "PCI" and ("service provider" or "Level 1/2"), in one quote. "Our service providers" and "Level 1 support" no longer clear it.
- **H1:** unchanged ("BAA" wording is already specific).

### 5. Search once per checklist piece

`retrieval.mode: per_piece`, top 3 passages per piece, at most 9 per rule. This fixes the C1 misses on Argyle and Truv (evidence on saved pages, not surfaced by one search per rule). Not retrieved is now an adopted status: never shown to the vendor as Not met, left out of the score, and a Not retrieved Knockout holds the verdict.

### 6. Applicability is labeled when there was no intake call

With no `intake.yaml`, F1/F2/C9 applicability is drafted from public pages, listed in Run Details, and every verdict carries "Applicability drafted from public pages; confirm at intake."

### 7. Run history shows what decides the verdict

Columns: verdict, decided by, Knockouts cleared (for example 1 of 2), required_score, Met and Partial counts.

## Effect on the Nov 13 results

**Scoring change alone** (statuses as the live report shows them, Partial = 0.5). Verdicts do not move at this layer; the score now separates vendors the old count tied:

| Vendor | Current verdict | Met (Knockout + Required) | Partial | required_score |
|---|---|---|---|---|
| Argyle | Passes With Gaps | 1 of 11 | 9 | 50% |
| Rutter | Passes With Gaps | 0 of 11 | 7 | 32% |
| Akoya | Passes With Gaps | 1 of 10 | 4 | 30% |
| Pinwheel | Does Not Pass | 0 of 12 | 7 | 29% |
| Quiltt | Does Not Pass | 1 of 11 | 4 | 27% |
| Truv | Passes With Gaps | 0 of 11 | 5 | 23% |
| MX | Does Not Pass | 0 of 11 | 5 | 23% |
| Atomic | Does Not Pass | 0 of 12 | 5 | 21% |
| Method | Does Not Pass | 0 of 12 | 3 | 12.5% |
| Teller | Does Not Pass | 0 of 11 | 1 | 5% |

Truv and Teller, both "0 of 11" under v0.4, now read 23% and 5%.

**Full re-score (needs a re-run).** Statuses will move once the met_standard and per-piece search run. Expected direction, not a result:
- Many Partials become Met (for example Truv C5 and C4 if two pieces are quoted), so Met counts and scores rise.
- Some Not met on C1 should become Met or Partial once per-piece search finds the industry pages.
- **Argyle could move to Does Not Pass.** Its F1 is Partial and it cleared the Knockout under the old keyword test. If the quote that cleared it does not also say "PCI", the tighter test fails it. Check Argyle's F1 quote before using it as an example.
- No vendor will reach Passes while it has any Required rule Not met; most have three or more.

## Engine status (Dec 6 2026, branch `v05-runs`)

Done for runs made with `--rulebook config/rulebooks/regulated_v0.5.yaml` (items 2 to 6): per-piece search in `src/simulate.py` (`search()`); status, review flags, stale-date cap, `knockout_match`, scores and the verdict in `src/evaluate.py` (ported from `tools/v05_reference.py`; tests in `tests/test_evaluate_v05.py`); `src/score.py` and `src/report.py` use it for any run whose file records the v0.5 `evaluation` block. The dashboard shows v0.5 statuses (Not Retrieved and Not Collected as a gray chip, never Not Met), Pending Review, the Required Score in the scoreboard, and ranks v0.5 runs by verdict, knockouts cleared, then required score. v0.4 runs score exactly as before.

Not done: item 1 (the default rulebook is still v0.4, so the live test, Methods page and other vendors stay on v0.4), item 7 beyond the Requirements intro line, item 8, and the applicability note (section 6). Re-run on v0.5 so far: Akoya, Quiltt, Argyle, Truv.

## Engine work (as planned; see Engine status above)

| # | Work | Where | Suggested owner |
|---|---|---|---|
| 1 | Point the default rulebook to v0.5 (`REGULATED` in `src/rulebook.py`); add a hash test when v0.5 is frozen; keep v0.4 and its test | `src/rulebook.py`, `tests/` | Meredith |
| 2 | Implement `evaluation.status_rule`, review flags and stale-date cap | `src/status.py` | Meredith |
| 3 | Implement `knockout_match` (all groups in one quote) | `src/status.py` | Meredith |
| 4 | Per-piece retrieval | retrieval step | Meredith |
| 5 | Assign Not retrieved; exclude it from scores; Pending review verdict | `src/status.py`, dashboard | Meredith |
| 6 | required_score, decided_by, Knockouts cleared, new ranking and run history columns | dashboard | Meredith |
| 7 | Site copy: "A vendor passes only when it meets every required gate" is no longer true; update Requirements panel and Methods page | site | Meredith / Kuanchen |
| 8 | Update the rulebook document (Section 2 report statuses, verdict rules, change log) to match v0.5 | Rulebook docx | Kuanchen |
| 9 | Re-run the 10 fintech vendors on v0.5; freeze v0.5 before any gold labels | runs | Team |

`tools/v05_reference.py` is a working reference for items 2, 3, 5 and the verdict, with checks that run against this YAML (`python -m tools.v05_reference`). `tests/test_rules_v05.py` runs those checks and confirms v0.4 is untouched and still the default.

## If the engine is not updated before Dec 8

Present v0.5 as the decided fix, not as results. Use the scoring table above (it is computed from the published statuses, nothing re-run). Do not show re-scored verdicts that were not produced by a run.

## Still open

- 75% Passes threshold and the half-credit weight are placeholders; calibrate against the golden labels.
- Core and min_pieces choices per rule are the team's judgment until the rule-sort test confirms them.
- F2: "SOC 1" with no type still counts as core; consider requiring "Type II" in the same quote.
- C8: whether "as set out in our DPA" counts (still open from v0.4).
- A Required-score floor (drop vendors with almost no evidence) was considered and not added: it would be a new disqualification route with no evidence behind it yet.
- Golden labels made against the v0.4 Met definition need relabeling against v0.5.
