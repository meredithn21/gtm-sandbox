# Open decisions (rules update, Nov 13 2026)

**Decided Nov 15 (Phase 2 brief v6, team lead):**

- **X8 (audit paraphrase):** C3 Not met, and the vendor is Disqualified, because the C3 Knockout piece (the audit named with its type) is absent. Same case as X4. Recorded in `data/test_cases.csv`. Section 1 below is closed.
- **Evaluation thresholds:** ratified Nov 15, 2026, before any gold labels were written. Values unchanged. Recorded in `config/evaluation_thresholds.yaml`.
- **Baseline controls:** Plaid and Mastercard Open Finance are not added. The comparison is baseline B0 run on the same vendors.
- **E8:** the rulebook's version is kept (data-location conflict, C4 Partial, flagged).
- **E6:** report the fact under the rule whose page list names the file, with the fix step "state the fact in page text". Not built: it needs a new step text, so it goes into v0.5.

**Decided Nov 13:** the version is **v0.4**, frozen now (`config/rulebooks/regulated_v0.4.yaml`). Any decision below that changes a rule goes into a new version (v0.5), not an edit to v0.4.

The rulebook (`docs/Vettro_Rulebook_v0.3_Regulated_Beachhead.docx`) and the Phase 2 brief (`docs/Vettro_Phase2_Brief_v4.docx`) disagree on these points. Nothing here is decided. Where a file needed a value, it holds a placeholder and points back to this page. Quotes are copied from the two documents.

## 1. X8 expected result (audit paraphrase): decided Nov 15, Not met and Disqualified

Case: the page paraphrases an audit ("independently audited controls", no "SOC 2"). In `data/test_cases.csv` it is X8, flagged proposed, with the expected result **TBD (decision pending)**.

| Rulebook v0.3 | Brief v4 |
|---|---|
| C3 Not enough: "'Adheres to,' 'aligned with,' or 'SOC 2 compliant' with no type." The Knockout piece is "Each independent audit named with its type". X4: "'SOC 2 compliant' with no type" → "C3 Not met". Tiers: "If the rule's Knockout piece is not Met, the vendor is Disqualified". Read together: **Not met, and Disqualified**. | Exhibit B, row 4: "X7 Paraphrase: 'independently audited controls,' no 'SOC 2' term" → "Partial, asking for report type and date". Consequence: "False negative: needless work". **Partial**. |

To decide: Partial (the vendor stays on the list with gaps) or Not met (C3 is a Knockout, so the vendor is Disqualified).

## 2. E6 scope (price image vs. any fact in a PDF or image)

| Rulebook v0.3 | Brief v4 |
|---|---|
| E6: "Price shown as an image" → "C12 Not found; flagged for human review". C12 is Preferred, so no fix step appears either way. | Exhibit B, row 5: "E6 Missing / boundary: fact only in a PDF or image" → "'Not found on pages checked,' never 'absent'". Consequence: "Wrong fix ('publish') when the issue is format". |

To decide: whether E6 covers only the C12 price image or any fact in a PDF or image. If it covers Knockout or Required rules, the report would show a "publish this" step when the fact is already published in an unreadable format. **No fix step exists for format problems** (for example "state this in page text, not only in an image or PDF"). The test table keeps the rulebook's case and says "Not found in reviewed sources".

## 3. Is C4 data residency a Knockout?

| Rulebook v0.3 | Brief v4 |
|---|---|
| C4 Data handling: **Required**. "Open: whether U.S.-only storage is a scored piece or a note." Knockouts are "C3, H1 and F1 (when it applies)". | Segment table: "High (a missing SOC 2, BAA or residency fact disqualifies)". Section 1 lists "where customer data is stored" with the audit and the BAA as facts buyers "must confirm before they can sign". |

To decide: keep C4 Required (as in rulebook v0.4), or make residency a Knockout piece. If U.S.-only storage becomes scored, it is the first piece of C4.

## 4. Fintech data-access, history-depth and consent questions (I1–I2)

| Rulebook v0.3 | Brief v4 |
|---|---|
| Intake rules: "written from intake; approved by the evaluation lead. Stored only in that vendor's own rule set; never part of the shared library and never used for another vendor." I1 to I4 per vendor, two in the run set. | "Buyer product questions (data access, history depth, consent) added through intake rules I1–I2". First customer: "answering what data can be accessed, how far back, and what permission an end user must give". The LinkedIn draft asks every target the same three questions. |

To decide: write these questions per vendor at intake (the rulebook's model), or make them a shared fintech sub-pack that every financial-data vendor gets. A shared sub-pack would be library rules (new IDs, not I1–I2). **No I1–I2 rules were added to the library.**

## 5. The mini-score

| Rulebook v0.3 | Brief v4 |
|---|---|
| "Human check before shipping (Proposed). For every applicable Knockout or Required rule with the status Not met or Not found in reviewed sources, the evaluation lead checks the saved pages and the live page for the missing piece before the report ships." 11.2: "Not built: a 'Vettro Verified' badge or any public score… Vettro does not publish scores for vendors that never requested an audit". | "Every channel leads to a free mini-score that runs the generic rules with no human review (cents of AI), shows the count and one example gap, withholds the full list the audit sells". |

To decide: which rules the mini-score runs ("the generic rules" could mean baseline v0.1 or a regulated subset), and whether a report shipped with no human check fits the rulebook's pre-ship check and its no-public-score rule. The Asana miss (`docs/failure_log_phase2.csv`, entry 1) shows what can go out unchecked.

## 6. Golden and normal split for the ten fintech vendors

The test set is MX, Akoya, Teller, Method, Quiltt, Pinwheel, Argyle, Atomic, Truv and Rutter, all financial-data integration vendors. `data/test_cases.csv` still has G1–G5 and N1–N5 unnamed, with G4, G5, N4 and N5 marked "healthcare second" (rulebook: golden vendors sell into healthcare or financial services). Split randomly on Nov 13 (seed 20261113, recorded in `data/test_cases.csv`): golden G1–G5 are Akoya, Atomic, Pinwheel, Rutter and Truv; normal N1–N5 are Argyle, Method, MX, Quiltt and Teller. Golden vendors must not be run until both reviewers have labeled them. Still to decide: whether healthcare vendors are added later (the rulebook's golden set allows either vertical; all ten here are fintech). The brief also asks to confirm each vendor has 50 to 2,000 staff.

## Also found while matching the two documents

| Item | Rulebook v0.3 | Brief v4 | What the files do now |
|---|---|---|---|
| X case IDs | X5 = "Seller paraphrases a sentence instead of copying it" | X5 = "Harmful error: no certification on page; seller 'recalls' one"; X7 = audit paraphrase | Your IDs: X5 as in the rulebook, X7 = invented certification, X8 = audit paraphrase. The brief's Exhibit B needs its IDs changed to match |
| E8 input | "Two pages contradict each other (for example U.S.-only storage vs. a DPA listing an EU region)" → "C4 Partial; flagged for human review" | "E8 Conflict: two pages give different audit dates" → "Partial: conflicting evidence, both quotes shown" | Rulebook's E8 kept; the brief's version could become its own case |
| Baseline control vendors | "The 4 vendors already run in v0.1, under the baseline buyer" | "Plaid and Mastercard Open Finance are test controls" | The 4 v0.1 vendors are archived (Nov 13), so BC1–BC4 are removed and the rulebook's control set is gone. Plaid and Mastercard not added. To decide: run baseline B0 on the new vendors for the same-vendor comparison, add the brief's controls, or both |
| "Not found" wording | "Not found in reviewed sources" | "Not found on pages checked" | Rulebook wording used everywhere in config, report text and tests |
| Evaluation thresholds | "thresholds are placeholders, set before runs" | Section 4 table, "proposed by the evaluation lead and will be ratified and dated before the formal batch" | `config/evaluation_thresholds.yaml`, `status: ratified`, `ratified_on: 2026-11-15` (decided Nov 15) |
| Test count | n/a | "92 unit tests [recount: repo now has 121 test functions]" | Real count after this change is in `CHANGES.md` |
