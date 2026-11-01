# Failure Log

Status: draft for team review (Phase 2). Owner: Meredith, with the evaluation lead adding entries from test batches.

What broke, how we found it, what we changed, and where it stands. Entries 1 to 9 come from `docs/ai_use_record.md`, `docs/limitations.md` and the saved run files. Add new entries at the bottom using the template.

## Summary

| # | Date | Area | Failure | Status |
|---|---|---|---|---|
| 1 | 2026-10-24 | Retrieval | Search missed Asana's plan prices and developer docs | Fixed |
| 2 | 2026-10-24 | Quote check | Copying artifacts (curly quotes, dashes) caused false "not verified" flags | Fixed |
| 3 | 2026-10-24 | Collection | A browser copy changed one non-breaking space | Fixed |
| 4 | 2026-10-24 | Ingest | Workfront's certification list could not be retrieved | Fixed, with a residual limit |
| 5 | 2026-10-24 | Scoring | An overruled buyer pass was still counted as a pass for accuracy | Fixed |
| 6 | 2026-10-24 | Retrieval | Asana's data regions are published but were not retrieved, so the report tells Asana to publish them | **Open, high priority** |
| 7 | 2026-10-24 | Collection | Prices garbled when read without JavaScript (Teamwork, Smartsheet) | Open, accepted as a known limit |
| 8 | 2026-10-24 | Models | Temperature cannot be set through the CLIs | Mitigated by repeats; batch not yet run |
| 9 | 2026-10-29 | Models | Codex does not report which model it used | Open |

## Entries

### 1. Search missed pricing and developer docs
- **What broke:** With the question alone as the search query, BM25 did not rank Asana's plan prices or developer docs in the top 3 passages, so the seller could not quote them.
- **How we found it:** Read the retrieved passages for each rule on the first Asana run.
- **What changed:** The query now includes the rule's evidence standard ("Prices or a clear pricing formula"), the same way a buyer would explain what they need to see.
- **Result:** Pricing and docs passages retrieved on later Asana runs. The trade-off is documented in `docs/limitations.md`.

### 2. False "not verified" flags from copying artifacts
- **What broke:** Models swap curly quotes and dashes for straight ones when copying, so real quotes failed the exact-match check.
- **How we found it:** Quote check results on the first Asana runs.
- **What changed:** `verify.py` treats curly and straight quotes and dashes as the same. Matching stays strict otherwise: one changed word or a "..." splice fails.
- **Result:** 19 of 19 quotes verified on the second Asana run. Across the four runs saved with the checker (Asana, Smartsheet, Teamwork, Workfront), 79 of 79 quotes verified.

### 3. Non-breaking space changed in a browser copy
- **What broke:** One page copied from a browser had a non-breaking space turned into a normal space, so the saved file did not match the live page.
- **How we found it:** The SHA-256 hash of the saved file did not match the hash computed in the browser.
- **What changed:** Fixed the file. `verify.py` also normalizes non-breaking spaces.
- **Result:** Hash matches.

### 4. Workfront's certification list could not be retrieved
- **What broke:** Text copied from a browser separates lines with single line breaks, so Workfront's whole certification list arrived as one oversized paragraph and never ranked well.
- **How we found it:** Checked retrieval for every rule and vendor without model calls.
- **What changed:** `ingest.py` splits paragraphs over 160 words at line breaks.
- **Result:** Certifications retrieved. Workfront's Security Cert gate was Met on 2026-10-29 with 17 verified quotes. Residual limit: a long list can be split from its product heading.

### 5. Overruled buyer pass counted as a pass
- **What broke:** When the buyer said pass but no quote was verified, scoring correctly marked the rule not met, but the accuracy metric still counted it as a pass.
- **How we found it:** Writing tests for `run_tests.py` with stand-in agents.
- **What changed:** An overruled pass counts as fail for accuracy.
- **Result:** Covered by tests in `tests/test_run_tests.py`.

### 6. Published data regions not retrieved (open)
- **What broke:** Asana names its data regions (Europe, Australia, Japan) on its trust page, but that passage was not in the top 3 for the data-handling question. Data Handling was rated Partial, and Insights tells Asana to "name the regions or countries where customer data is stored", which it already does.
- **How we found it:** Compared the trust page with the retrieved passages.
- **Why it matters:** This is a false finding about the customer's own site. A CMO who sees it will doubt every other finding. Because Data Handling is a Required gate, it can also change the verdict and the ranking.
- **What changed so far:** Documented in `docs/limitations.md`.
- **Next:** (a) Test `top_k` of 5 against 3 on all vendors and record the effect on accuracy and cost. (b) Consider one search per missing part instead of one per rule. (c) Gold labels will show how often this happens. Owner: Meredith, with the evaluation lead.

### 7. Prices garbled without JavaScript (open)
- **What broke:** Teamwork's currency symbol is filled in by JavaScript, so the text reads "&9 .99". Smartsheet's monthly and yearly prices run together ("$129" for $12 and $9).
- **How we found it:** Reading the collected page text.
- **Decision:** Kept as collected, because this is what a reader that does not run JavaScript sees.
- **Open question:** Adobe and monday.com pages were read with JavaScript, the others without, so vendors were not read the same way. Decide whether to re-collect all test vendors one way before the final batch.

### 8. No temperature control
- **What broke:** The Claude Code and Codex CLIs do not expose temperature, so the same input can give different verdicts.
- **What changed:** The test plan runs every case 3 times and reports stability.
- **Status:** The 24-case batch has not been run yet.

### 9. Codex does not report its model
- **What broke:** Run files record the buyer model as "tool default (not reported)".
- **Why it matters:** Graders and judges will ask which model judged the vendors. Results are not reproducible if the default changes.
- **Next:** Set the buyer model explicitly in `config/settings.yaml` and both files in `config/test_settings/` before the test batch.

## Observations to check (not yet failures)

- **The quote checker has not caught a real fabrication yet.** In all five saved runs, every quote verified and no buyer pass was overruled. The checker has only been tested with fabricated quotes in unit tests. An adversarial test case is needed (see `docs/responsible_deployment_map.md`).
- **Every vendor run so far ends in "Not Met".** Both Asana runs and the Smartsheet, Teamwork and Workfront runs were rejected. Gold labels will show whether the vendors truly miss these requirements or the rulebook and retrieval are too strict. Smartsheet's Security Cert came back "unverified"; check it by hand first.

## Direction changes

| Date | Change | Reason |
|---|---|---|
| 2026-10-26 | Site reworked for a buyer-side version (v2) | Team explored the buyer-side vendor pre-check concept |
| 2026-10-28 | v2 archived; seller-side v1 restored | Team decided to keep the CMO-facing Friction Report |

## Template for new entries

```
### N. Short title
- **Date:**
- **Area:** collection / ingest / retrieval / seller / buyer / quote check / scoring / steps / site / test runner
- **What broke:**
- **How we found it:** (run id, test, customer session, review)
- **What changed:**
- **Result:** (run id or test that shows the fix worked)
- **Status:** Fixed / Open / Accepted limit
- **Logged by:**
```
