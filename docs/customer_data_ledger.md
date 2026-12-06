# Customer Data Ledger

Status: draft for team review (Phase 2). Owner: Costas. Items marked **PROPOSED** need team sign-off.

Every important data input: why we need it, how sensitive it is, who benefits, what the person or company would expect, how long we keep it, and whether we use, restrict or reject it. Section A covers the system as built. Section B covers customer testing, which starts this month. Section C lists data we chose not to collect.

Sensitivity scale: **Low** (public, no person identified), **Medium** (identifies a person or contains business information that is not public), **High** (confidential commercial information, or personal data beyond a name and work contact).

## A. Data in the system as built

| # | Data input | Why we need it | Sensitivity | Customer benefit | Business benefit | Consent and expectation | Retention | Decision |
|---|---|---|---|---|---|---|---|---|
| A1 | Public page text from the customer's own site (pricing, trust, security, docs) | It is the evidence the simulated buyer checks | Low. Public, but the text is the vendor's content | Sees what an AI buyer can and cannot verify | Core product input | Published for anyone to read. Collected without logging in. **Gap:** robots.txt and site terms are not checked today | Saved in `data/vendors/` in a **public** GitHub repo, indefinitely | **Use, restrict.** Public pages only; record URL and method in `vendor.json`. **PROPOSED:** check robots.txt and terms before collecting; keep real customer pages out of the public repo |
| A2 | Public page text from competitors the customer names | Needed for the Competition ranking | Low, but the competitor has not agreed to be compared | Sees how its public proof compares | Ranking is a selling point | The competitor did not ask to be included | Same as A1 | **Use, restrict.** Same rules as A1. **PROPOSED:** competitor results shared outside the team only after checking against live pages |
| A3 | Prompts and passages sent to the models | The seller and buyer need the text to answer and judge | Low today (public page text only) | None directly | Required to run | Sent to Anthropic (Claude Code) and OpenAI (Codex) under the subscription plans the team uses | Governed by each provider's terms for that plan. **Team to confirm** before any non-public customer data is sent | **Use, restrict.** Only public page text goes to models. Nothing a customer tells us privately is sent without their OK |
| A4 | Run files: passages, replies, quotes, verdicts, steps, token counts, cost | Audit trail; feeds the report and the test metrics | Low today; Medium once a customer's run reflects its private choice to be tested | Every finding can be traced to its source | Evaluation evidence for Phase 2 and 3 | Customer expects its report to stay private | `runs/` in the public repo, indefinitely | **Use, restrict.** **PROPOSED:** real customer runs go to `runs/private/`, which is already git-ignored, and are deleted after the course unless the customer asks to keep them |
| A5 | URLs typed into the Get Started form | Would tell the system which sites to check | Low (public URLs), but reveals who the customer sees as competitors | Starts their report | Shows demand | Today the form is a demo: nothing is sent or stored | Browser memory only; gone on reload | **Use (demo only).** If a real form is built, treat the competitor list as Medium (commercially revealing) |
| A6 | Review decisions: Add to Plan, Skip, skip reason, optional note | Builds the customer's improvement plan | Medium. Notes may contain internal plans | Their plan, saved between visits | Skip reasons show which findings are wrong or unhelpful | Saved only in the customer's own browser, under `gtm-sandbox-reviews` | Until the customer clears browser data | **Use, restrict.** Stays local. **PROPOSED:** collect skip reasons only with explicit consent (for example an "Send feedback to Vettro" button), never automatically |
| A7 | Side-panel preference (`vettro:side-pane:collapsed`) | Remembers whether the panel is hidden | Low | Convenience | None | Local to the browser | Until cleared | **Use** |
| A8 | Site visit requests (IP address, browser) seen by Vercel hosting and Google Fonts | Serving the site and its fonts | Low to Medium (IP address) | None | None | Standard for any website; no analytics or tracking scripts are used | Per Vercel's and Google's own policies | **Accept.** **PROPOSED:** add one line on the About page saying no analytics are used |
| A10 | API keys pasted in the AI Settings panel (`#live`) for the live test | The live test calls the Anthropic and OpenAI APIs | High (a key spends money on the owner's account) | None | Lets the demo run live | The person pasting expects the key to be used for this tab only | Browser tab memory until reload, close or Disconnect; in the function only for the request. Never stored or logged (implemented and tested; see `docs/system_interaction_map.md` section 9) | **Use, restrict.** Demo keys only, with a low spend limit; delete them after the demo |
| A11 | Live-test prompts: rule text and up to three saved public passages per rule (seller), rule text and the seller's reply (buyer) | The seller and buyer need the text to answer and judge | Low (public page text and team-written rules) | None directly | The live demo | Sent to Anthropic and OpenAI through their APIs under the key owner's API terms; OpenAI requests set `store: false` | Governed by each provider's API terms (not checked) | **Use** |
| A9 | Gold labels written by the team | Ground truth for accuracy | Low | Indirect (a more accurate report) | Evaluation | Team-created | In the repo | **Use** |

## B. Data from customer and stakeholder testing (PROPOSED rules)

| # | Data input | Why we need it | Sensitivity | Customer benefit | Business benefit | Consent and expectation | Retention | Decision |
|---|---|---|---|---|---|---|---|---|
| B1 | Tester's name, title, company, email | To schedule sessions and show we spoke with real buyers | Medium | None directly | Customer evidence for Phases 2 and 3 | Tester agrees to be contacted for a class project | Team's private Google Drive, not GitHub. Delete after final grades unless the tester agrees to stay in touch | **Use, restrict.** Deliverables use role and company type only ("VP Product Marketing, mid-market SaaS") unless the tester agrees to be named |
| B2 | Interview notes and answers | Evidence of the problem, usefulness and price | Medium | None directly | Core Phase 2 and 3 evidence | Tester knows notes are taken and how they are used | Private Drive. Quotes in deliverables are anonymized | **Use, restrict** |
| B3 | Audio or video recordings | Accurate notes | Medium to High | None | Accuracy | Recording only with the tester's spoken or written OK at the start | Delete once notes are checked, and no later than Dec 11, 2026 | **Restrict.** Optional; notes are enough |
| B4 | Tester's accuracy check of its own report (each finding marked right or wrong) | Measures false findings on real sites | Medium | They see what we got wrong | The strongest accuracy evidence we can get | Tester chooses to share | Private Drive; summary counts in deliverables | **Use** |
| B5 | Price reactions and stated willingness to pay ($2,500 or $5,000 audit; Monitor tier) | Validates the pricing model | Medium (commercial intent) | None | Phase 3 economics | Tester knows it is a research question, not a sales offer | Private Drive; reported as counts and ranges | **Use, restrict.** Never present a research answer as a purchase commitment |
| B6 | Private business details the tester volunteers (lost deals, best customers, buyer requirements) | Could tailor the buyer's requirements, as in the customer-intake idea | High | A more relevant report | A possible premium feature | Tester must agree before it is written down or used | Private Drive only; never sent to a model or added to the repo without written OK | **Restrict.** Do not ask for it in Phase 2 unless the intake feature is approved |
| B7 | Running a report on the tester's own website | The tester's report is the test | Low (public pages) | Their own Friction Report | Real-world accuracy data | **Ask first**, even though the pages are public | Run file in `runs/private/`; deleted after the course unless the tester asks | **Use, restrict** |

## C. Data we chose not to collect

| Data | Reason |
|---|---|
| Content behind a login, paywall or request form (for example a SOC 2 report gated by a trust-center form) | Public pages only. An AI buyer's agent would face the same wall |
| Payment details | There is no checkout; prices on the site are placeholders |
| Analytics, tracking pixels, cookies | Not needed for the class demo; avoids consent banners |
| Personal data that appears on vendor pages (employee names, emails) | Not needed for any gate; trimmed when found |
| Data about the buyers who visit a vendor's site | Vettro checks a vendor's published proof, not who reads it |
| Automatic collection of review decisions or notes | Would surprise the user; see A6 |

## D. Open questions for the team

1. Should real customer page copies (A1) and runs (A4) be kept out of the public repo from the start of testing? Recommended: yes.
2. What do the Anthropic and OpenAI subscription terms say about how prompts are kept and used? Confirm before anything other than public page text is sent.
3. Do we add a robots.txt and terms check before collecting any new vendor? Recommended: yes, and log the result in `vendor.json`.
4. Who holds the testing contact list (B1), and where?

## Sign-off

| Item | Owner | Agreed (date) |
|---|---|---|
| Section A decisions | Team | |
| Section B testing rules | Samira, Tommaso, Costas | |
| Answers to section D | Team | |
