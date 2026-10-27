# Vettro site: header, pages and the Results layout

The current layout of the Results page (the buyer-side verdict, ranking and memo) and the shared header, footer and navigation. This file covers layout, navigation and behavior only. For colors, fonts, status chips, motion, logo and components, follow `BRAND.md` exactly; if the two ever conflict, `BRAND.md` wins for visual values and this file wins for structure.

This file describes the site **as built**. Vettro v1 (the seller-side Friction Report) is archived, read-only, in `Vettro_v1_CMO/`: never edit, import from or link to it. Section 9 lists what was removed on purpose: do not bring it back unless the user asks.

## 0. Before you change anything

1. Read `BRAND.md` fully.
2. Inspect the running app (`python -m http.server 8765 -d dashboard`, then http://localhost:8765) and `dashboard/app.js`, `helpers.js`, `styles.css`. Map field names to what exists.
3. Keep every route working: Home (`#home`, also the default for an empty or unknown hash), Get Started (`#get-started`, and `#get-started/running`), Results (`#results`, with an optional `/<run id>` that puts that run in its vendor's column, and `/<run id>/ranking` to open at the table), Methods (`#methods`), Sample Memo (`#sample`, no header link: reached only from Home's Sample Memo button), Run History (`#history`, from **All Runs** in the run switcher), About (`#about`). Old `#report`, `#plan`, `#compare` and `#evidence` links redirect to Results (with a rule in the link, to the ranking table). Browser tab titles: "Vettro" (Home), "{Page} · Vettro" elsewhere, "Results · Vettro" on Results, "Checking Vendors · Vettro" on the running screen.
4. Use the existing data. Never hard-code a vendor, date or count, and never invent a result: a requirement with no run behind it is "TBD".
5. Use `GROUP_LABELS`, `GATE_ORDER` and `TIER_LEGEND` from `helpers.js` for every list of requirements; never hard-code the order or the words in a component.
6. Take before and after screenshots at 1440 x 900 and 390 x 844 for any visible change.

## 1. Why the page is ordered this way

Answer first, then the proof, then what to do: the verdict and a summary the buyer can forward, the ranking with a quote behind every cell, the questions to send each vendor, and the memo to file.

## 2. Bands (every page)

1. **Header (scrolls away).** Only the logo and tagline: `logo-light.svg` at 220 px wide, with the tagline **"Software selection at the speed of AI"** directly below (Manrope 400, 12.8/18 px, Slate, as wide as the logo artwork). On desktop the logo links to Home.
2. **Teal navigation band (pinned).** A Vettro Teal band (52 px, `--subbar-h`) pinned to the top. It holds **Home · Get Started · Results · Methods**, left to right, and **About** at the right end. Ink text on Teal (9.1:1); the current page is bold with a 3 px Ink underline and `aria-current="page"` (Run History marks Results). **Under 768 px:** a **Menu** button (hamburger icon, `aria-expanded`, `aria-controls="site-menu"`), and tapping the logo also opens the menu. The menu drops down under the band as a white panel (48 px rows). It closes on choosing an item, Escape, a tap outside, or widening past 767 px; focus returns to whichever trigger opened it.
3. **Run bar.** Under the teal band, right-justified, **on Results and Run History only**: "Run:" and the run switcher (the five most recent runs, then **All Runs**). Picking a run puts it in its vendor's column on Results.
4. **Teal footer band.** At the bottom of every page, the same Vettro Teal and the same height token as the navigation band (`--subbar-h`), so the two stay in sync. On short pages it sits at the bottom of the window (the page is a flex column and `main` takes the slack). It reads "Vettro · a class demo by Graduate Group 4" on the left and "Simulated · text only" on the right; under 600 px only the left text shows, so the band keeps its height.

## 3. Results page, top to bottom

The order is Verdict, Editable Summary for Your Team, the ranking table, Evidence; then Questions for the Vendor and the Approval Memo options.

1. **"On This Page" list.** Links: Verdict · Ranking · Evidence · Questions · Approval Memo, in `<nav aria-label="On this page">`. At 1024 px and up it is a **left pane** (200 px) running the full height of the page, with a **Hide** button at the top (44 px; screen readers hear "Hide Panel") that collapses it to a 44 px **Show Panel** button; the choice is remembered in that browser (`vettro:side-pane:collapsed`). The pane holds only the toggle and the list: **no buttons**. Below 1024 px it is a horizontally scrolling row under the Verdict container. Scroll-spy sets `aria-current="location"`; jumps scroll and move focus without changing the route.
2. **Title row.** H1 "Results" on the left; on the right, three lines: **"{n} Vendors Checked"** (bold) · "Latest run {Month D, YYYY, h:mm A}" · the amber dot and "Simulated · Text Only".
3. **Verdict container** (Mist, 2 px Deep Teal outline, 24 px radius), holding in order:
   - **Verdict** (label above a Midnight Ink box). The headline (`<h2>`, Michroma 40/48, 32/40 on phones) and one line, from the rule in `config/buyer_manifest.yaml` (`verdict_rule`), applied by `resultsModel()` in `helpers.js`:
     - A vendor is **eligible** only if it meets every Required requirement. Eligible vendors rank by Preferred met, then Industry-Specific met; the rest follow, ranked by Required, then Preferred, then Industry-Specific met. Equal on every count = a tie, sharing a rank (1, 1, 3).
     - One winner: the vendor's name, "The best fit for your requirements: it meets every Required requirement, plus {p} of {P} Preferred."
     - Tie: "Tie", and the tied vendors named.
     - No eligible vendor: "No Eligible Vendor", and the closest named with its Required count.
     - One vendor checked: "Meets Every Required Item" or "More Information Needed", with its Required count.
   - Inside the dark box, at its bottom-right corner, "based on public evidence" in small italics (13/19). The memo uses the same box (`verdictBox()`).
   - **Editable Summary for Your Team**, below the verdict box: a white card with an editable text box, **Reset** (restores the generated text) and **Copy**. The text comes from `teamSummary()`: 1 to 3 sentences, at most 60 words, plain language, built only from the verdict, the tier counts and the requirements met or missing; gaps are "has not shown", never "does not have". The buyer's edit lasts while the vendors and requirements stay the same, and the memo uses it.
4. **Ranking** (H2 and one explanation line, generated from the verdict rule). One table: **vendors across the top, requirements down the left**.
   - The header row (sticky while the table scrolls) shows each vendor's rank ("1st", "Tied 1st"), name and an **Eligible** / **Not Eligible** tag. The first column (requirement names) is sticky on the left.
   - One rounded **container per tier**, in the order Required, Preferred, Industry-Specific, each wrapping all of that tier's rows: Required on Vettro Teal, Preferred on Bright Mint, Industry-Specific on Mist with a 2 px Deep Teal edge. A tier with no requirements is left out. Each container starts with a header row: "**{Tier}:** {legend}" (for example "**Required:** must be met") and, under each vendor, "{x} of {y} met".
   - Inside, one **white row bar per requirement**: its name (the buyer's own items carry a "Your Requirement" tag), then per vendor **one compact status chip only** (icon and a short label: Met, Partial, Not Met, No Verdict or TBD). No quotes, notes or links in the cells; an empty cell shows a dash. A buyer item has no run behind it: a neutral **TBD** chip. The proof is in Evidence, below.
   - Built as one CSS grid; the header, each container and each row are subgrids, so the vendor columns line up across all three containers and the container colors run the full width of the scrolling area. Screen readers get `role="table"`, `rowgroup`, `row`, `columnheader`, `rowheader` and `cell`.
   - Columns are sized to their content (requirement column 170 px to 2fr; vendor columns as wide as their chips and tags, then sharing the rest). The table shows at its **full length**: no fixed or maximum height and no inner vertical scroll. From 1024 px four vendors fit without scrolling and the header row sticks under the navigation band; below 1024 px the table may scroll **sideways** inside its white frame (never the page), with a line at the pinned column once scrolled and a white edge fade where more columns wait.
5. **Evidence** (H2; on the next line "Every quote below was checked against the page it cites." with a chip at the right end of the line, "{x} of {y} Quotes Verified", for the vendor shown; the chip describes quotes matching their pages, never a vendor). Styled after the v1 Evidence section (styles copied, nothing imported from the archive).
   - **Vendor tabs** (`role="tablist"`; arrow keys, Home and End) above the accordion, defaulting to the top-ranked vendor (the first vendor if none is ranked).
   - One rounded container per tier (Required, Preferred, Industry-Specific; the ranking table's colors), each with its tier name and "{x} of {y} met"; empty tiers left out.
   - Inside, one white accordion row per requirement: status icon, name, quote count, status chip and a chevron, as a button with `aria-expanded`. All rows start collapsed except the first requirement not fully met. Expanded: each quote in its own Mist box (IBM Plex Mono) with its source label on the right ("Trust page", linked), then **"Buyer's Note (Model Text)"**.
   - A Required requirement not fully met gets the red **Deciding Factor** tag and a 2 px red outline.
   - Evidence only: no Add to Plan, Skip, Fix First or fix-your-site content.
6. **Questions for the Vendor** (H2 and one line). One card per vendor with a plain-text, email-ready block: "Subject: Questions from our review of {Vendor}", "Hello [Contact name], …", a numbered list with one neutral question per requirement not fully met (Partial, Not Met, No Verdict or Not Checked Yet), each labeled with its requirement and with its own **Copy**, then a short closing and "[Your name]". **Copy Email** copies the whole block. A vendor with no gaps shows "No open questions". Questions come from `vendorQuestions()`: built from the requirement and from what the evidence did or did not show (which parts were found), never accusing the vendor. Copy only; nothing is sent.
7. **Approval Memo** (H2 and one line). A **Memo Options** card (one segmented control per vendor: **Full Details** (default) · **Summary** · **Omit**) beside **Export Approval Memo** (primary) and "In the print dialog, choose Save as PDF." The vendors the Verdict names (winner, tied vendors, the closest, or the one vendor checked) can't be omitted: Omit is disabled, with the hint "Named in the Verdict, so it stays in the memo." The choices change only the memo, never the ranking, the verdict or the Copy buttons, and last only while the page is open.

## 3a. Approval Memo (print to PDF)

Printed from `#print-root` with `memoDocument()`, which reuses the page's verdict, summary and ranking-table builders, so the two can't drift apart. In order: the logo, "Approval Memo", the vendors checked and the latest run time; the **Verdict** (the same box as the page, with "based on public evidence"); **Editable Summary for Your Team** (the buyer's edited text); the **Ranking** table (every vendor, with its original rank, chips and tier counts); then one section per vendor that isn't omitted, in rank order:
- **Full Details** starts on a new page: rank, name, eligibility, tier counts and the quotes chip, then the same Evidence as the page, **fully expanded** (not an accordion; each quote's page name and URL), then the vendor's question email.
- **Summary**: rank, name, eligibility and tier counts, and each requirement with its chip.

A requirement row is never split across pages. The footer says the results are simulated and text-only, that requirements added after a run show as TBD, and that a human reviewer makes the final call. The sample on the Sample Memo page (`dashboard/sample/vettro-sample-approval-memo-asana.pdf`) is printed from this builder.

## 4. Responsive summary

| Width | Header | Results pane | Ranking table | Memo options |
|---|---|---|---|---|
| 1024 and up | logo left, About right | left pane, sticky | scrolls in its frame when wider than the column | beside the export button (900 px and up) |
| 600 to 1023 | same | row under the Verdict container | scrolls sideways in its frame | stacked above the button under 900 |
| under 600 | Menu button | row, scrolls sideways | narrower first column (132 to 150 px) | segments fill the width |

No horizontal page scroll at 390 px. Touch targets 44 px minimum.

## 5. Motion

Follow section 9 of `BRAND.md`. The eye-scan loader if loading takes over 300 ms; then reveal the Verdict box and title-row context once. No replay on in-page jumps or edits. Honor `prefers-reduced-motion`.

## 6. Accessibility

One `<header>` (logo), one main `<nav aria-label="Main">` in the teal band, one `<main>`, the "On this page" `<nav>` on Results, one `<footer>`. Headings in order (h1 page title, h2 sections and the verdict headline, h3 cards). The ranking grid is exposed as a table with row and column headers, and its scroll area is a focusable, labeled region. Memo options are native radio groups. Copy results are announced in the live region. Status is never color alone: tier names are in the container header text, and every chip has an icon and a word.

## 7. Wording

The tiers are **Required**, **Preferred** and **Industry-Specific** (never "Must-Have" or "Nice-to-Have"). The page is **Results**; its sections are **Verdict**, **Editable Summary for Your Team**, **Ranking**, **Evidence**, **Questions for the Vendor** and **Approval Memo**. A requirement with no result is **TBD**. Say "has not shown" or "has not proven", never "does not have". Never use the word "Verified" about a vendor (the Evidence chip "{x} of {y} Quotes Verified" describes quotes and may stay), and keep "verified", "safe", "secure", "guaranteed" and "best on the market" out of the summary; say "best fit for our requirements", never just "best". All labels are in Title Case and all body and status text in sentence case, per BRAND.md section 7.

## 8. Out of scope

Do not change scoring, quote verification, step rules or the engine's rulebook (`rules` in `config/buyer_manifest.yaml`). The buyer's requirements live in their own list there (`buyer_requirements`, every seeded item a placeholder) and are not run by the engine yet. No accounts, saved profiles, sending email, change alerts, or new prices or market numbers.

## 8a. Home, Methods, Get Started, Sample Memo and About

- **Home:** a Midnight Ink hero ("Should we approve this vendor? Get the answer with receipts.", subhead, **Our Methods** → `#methods`, **Sample Memo** → `#sample`, and a receipts note), then: Vendor Claims Are Easy. Proof Is Harder.; What You Get From Vettro (six cards, including "Explain your pick in plain language."); How It Works (three numbered cards); Findings You Can Defend in a Meeting (four cards); Choose Your Plan (three plan cards); FAQ (accordion; id `h-faq`); and a closing Midnight Ink call to action. Every plan and call-to-action button goes to `#get-started`. No checkout, payment or sign-up.
- **Choose Your Plan** (subtext "Pick the plan that fits how your team buys software."): three equal-height cards in one row from 1024 px, stacked below; no card highlighted or badged. IT Service Firms ($300 per month), Regulated Firms ($9K–$18K per year), Smaller IT Teams ($2–$4 per agent per month), each with Best For and What You Get and a teal "Start: …" button to `#get-started`. The plans live in one place: `PLANS` at the top of `dashboard/app.js`. The closing call to action is one **Get Started** button.
- **Methods:** How the Gates Work (including that buyer requirements are checked alongside the five gates and that a human reviewer makes the final call); Required Gates (Teal) and Preferred Gates (Mint), one card per gate in `GATE_ORDER` (copy in `GATE_COPY`, checked against `config/buyer_manifest.yaml`); What the Ratings Mean (Met, Partial, Not Met, TBD); What Vettro Can and Can't Tell You.
- **Get Started** (a front-end demo; nothing is sent, checked or stored):
  - `#get-started`: H1 and intro; then a form column beside a dark "What Happens Next" card (stacks under 960 px). This page says "standard requirements", never "five gates". **Vendors to Check**: four "Vendor" fields (name or URL), the first Required. **Your Checklist**: Standard Requirements as locked rows (lock icon, their engine tier tag); Your Requirements, each an editable text box, a tier select (**Required or Preferred only**) and Remove, the seeded placeholder Preferred items (public trust center, annual third-party penetration test summary, public status page) tagged "Example"; an **Add Another Requirement** row (capped at `added_requirement_limit`, 10); then, 24 px further down, **Industry-Specific (Optional)** checkboxes, the only way to add an Industry-Specific requirement: **HIPAA-compliant** and **FERPA-compliant** (the same names on Results, Evidence and the memo), off by default. A row set to Industry-Specific from an earlier version moves to Preferred. **Check My Vendors** (Ink button, Bright Mint label) is disabled until the first vendor has text; no hint line.
  - `#get-started/running`: "Checking Your Vendors", a dark Progress card with the eye-scan loader, "Vendors in This Check" (chips Done, Checking Requirements, Queued; no row is highlighted) and a disabled **View Results** (set `DEMO_REPORT_READY` to `true` for the teal ready link).
  - The vendors and checklist live in memory only (`buyerSession`; no localStorage, no cookies). Results use the same checklist; a reload starts fresh. Results show the saved runs, not the vendors typed on the form.
- **Sample Memo:** the title, an "Open the PDF" button, one line, and the sample Approval Memo PDF embedded. No header link.
- **About:** the buyer-side pitch and Who Built It.
- No page shows file paths, run ids, model or provider names, or internal notes.

## 9. Removed on purpose: do not reintroduce

| Removed | Instead |
|---|---|
| The seller-side Friction Report: "Friction Findings", Requirements cards, Insights, improvement steps, Add to Plan / Skip, Your Plan, Generate Plan PDF, Generate Full Report, Customize Report, Evidence section, Competition section, Run Details, the Ranking box | Results (Verdict, Summary for Your Team, Ranking, Questions for the Vendor, Approval Memo). v1 is archived in `Vettro_v1_CMO/` |
| "How to fix your website" action steps anywhere | Questions for the vendor |
| Buttons in the left pane | The pane holds only Hide and the "On This Page" list |
| "Your Product" field and the highlighted product row on Get Started | Up to four equal Vendor fields; no row is highlighted |
| Vendors as rows and gates as columns (Competition) | Vendors across the top, requirements down the side, in tier containers |
| Per-row tier tags | One container per tier, named in its header row |
| The sample Friction Report PDF | The sample Approval Memo |
| The word "Verified" in anything a person reads | "Found on the cited page" |
| "Must-Have" / "Nice-to-Have" anywhere a person reads | "Required" / "Preferred" / "Industry-Specific" from `GROUP_LABELS` |
| Reading tip, Info (i) button, the header "Simulated" pill, Plan, Evidence and Competition tabs | Nothing; the page order does the orienting |
| A max-width on paragraphs, lists or hero text | Text fills its card or column |
| Buttons and links in dark cards aligned left | Aligned to the card's right inner edge |
| Run bar on every page | Run bar on Results and Run History only |
| Run id, model names, cost notes, quote sources as file paths | The page name ("Trust page"), linked to its public URL |
| Quotes, links and notes inside ranking-table cells; the table's inner scroll panel and maximum height | One status chip per cell; the table at full length; the proof in Evidence |
| "Not Checked Yet" and "Not run yet" | "TBD" |
| "Not Every Required Item Met" | "More Information Needed" |
| "Based on public evidence. A human reviewer makes the final call." under the verdict box | "based on public evidence" in small italics inside the box |
| The One-Time Vendor Review and Unlimited Vendor Reviews plans, their $1 prices, the "Re-Check Later" row, the "Unlimited Vendor Reviews" badge on Get Started | Choose Your Plan: three plans from `PLANS` |
| Industry-Specific in the tier dropdowns on Get Started | Required or Preferred only; Industry-Specific comes from the checkboxes |
