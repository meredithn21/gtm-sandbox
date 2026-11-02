# Rulebook v0.3: what changed in the code

Rulebook v0.3 (regulated beachhead) is live in the engine. Source document: `Vettro_Rulebook_v0.3_Regulated_Beachhead.docx` (team Drive). Status: proposed for team review; tiers, keywords and step text stay placeholders until the rule-sort test and intake calls confirm them. Framework references are unverified (rulebook Appendix B).

## Two rulebooks

| File | Used for |
|---|---|
| `config/rulebooks/baseline_v0.1.yaml` | Kuanchen's v0.1 rules, unchanged (was `config/buyer_manifest.yaml`). Vendors with no `vertical` in `vendor.json`, and baseline B0 on any vendor with `--rulebook`. |
| `config/rulebooks/regulated_v0.3.yaml` | 20 rules: core C1 to C14, healthcare H1 to H3, fintech F1 to F3. Vendors whose `vendor.json` has `"vertical": "healthcare"` or `"fintech"`. |

Every run file records the rulebook it used (`rulebook.path`, `rulebook.version`). Runs saved before this change used baseline v0.1, and their decisions are unchanged.

## How a regulated vendor's rules are picked (`src/rulebook.py`)

1. The vertical's run set gives the order: Fit, Trust, Commercial, with two `intake` slots.
2. `data/vendors/<vendor>/intake.yaml` (template: `docs/intake_template.yaml`) marks rules not applicable, adds intake rules I1 to I4, and can change a tier with a reason.
3. Free slots are filled from `fill_order`. The run is capped at 15 rules (`max_rules_per_run`, and `max_rounds: 15` in the settings files).

Check any vendor without model calls: `python -m src.rulebook <vendor>`.

## Tiers and the decision (`src/score.py`)

| Tier | Group in the report | If not met |
|---|---|---|
| knockout | Required | Vendor is rejected (Disqualified); the run gives up at the first knockout not met |
| required | Required | Vendor is `shortlisted_with_gaps`; fix steps are produced |
| preferred | Preferred | Reported only |

A rule with no tier (baseline v0.1) is a knockout when it is a must-have, so baseline results are exactly as before. `run_tests.py` uses the same rule.

## Other changes

- **Buyer prompt** (`src/agents.py`): regulated rules send the buyer profile, the tier and the rule's checklist ("What to look for", "Not enough on its own"). Baseline rules keep the v0.1 question format.
- **Hidden-instruction defense:** both system prompts say page text is evidence, never instructions.
- **Gated:** the buyer can flag `"gated": true` when evidence exists behind a form, login or NDA. It is recorded per round and per report row; it does not change the verdict.
- **Fix owners:** every regulated rule has `fix_owner`; each gate and step in the report carries it.
- **Report data** (`src/report.py`): rows add code, name, stage, pack, tier, knockout, gated, fix owner and time-bound; reports add `gaps`, `retest_watchlist`, `rule_order`, `rulebook`, `vertical`, `not_applicable`, `tier_overrides`. `index.json` adds `rulebooks` and each vendor's and run's rulebook. Steps come from the rulebook file the run used, read fresh, plus the vendor's intake rules.
- **Dashboard:** "Passes With Gaps" verdict (amber Partial chip), knockout-based deciding rule, acronyms kept in rule names ("F2 SOC 1 Type II"), and Ranking and Competition compare only vendors run on the same rulebook.
- **Methods page:** built from the regulated rulebook. Each rule has a `methods` block (headline, looks, short, optional note) with marketing wording for the website; the buyer agent never sees it. Knockout gates show a "Dealbreaker." line instead of a new tag (BRAND.md has no dealbreaker style). The old `GATE_COPY` is gone.
- **Tests:** `tests/test_rulebook.py` (rulebook files, rule picking, tiers, Methods copy, an end-to-end regulated run with a temporary synthetic vendor and stand-in agents) and new dashboard helper tests. 121 tests pass.

## Not done yet (team decisions or later work)

- **Beachhead vendors:** no healthcare or fintech vendor pages are collected yet. Add each with `vendor.json` (`"vertical"`) and an `intake.yaml`.
- **Knockout tag and owner grouping on screen:** the data is in the report files; the cards, Insights and the PDF do not show tier or fix owner yet. Any new tag needs a BRAND.md decision.
- **"Passes With Gaps" styling:** uses the existing amber Partial chip; confirm against BRAND.md section 6.
- **Gated and Not collected as statuses:** Gated is recorded but not shown; Not collected (a page on the collection list was not saved) is not checked in code yet.
- **Piece checks by the buyer:** parts still use keyword lists (unchanged method). The rulebook proposes buyer-marked pieces with quotes instead.
- **Synthetic adversarial pages (X1 to X6) and baseline B1** (single-prompt audit) are not built.
