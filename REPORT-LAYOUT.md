# Vettro site: header, pages and the Friction Findings layout

The current layout of the Friction Findings page (the run report) and the shared header and navigation. This file covers layout, navigation and behavior only. For colors, fonts, status chips, motion, logo and components, follow `BRAND.md` exactly; if the two ever conflict, `BRAND.md` wins for visual values and this file wins for structure.

This file describes the page **as built**. Earlier versions asked for things that have since been removed on purpose. Section 9 lists them: do not bring them back unless the user asks.

## 0. Before you change anything

1. Read `BRAND.md` fully.
2. Inspect the running app (`python -m http.server 8765 -d dashboard`, then http://localhost:8765) and `dashboard/app.js`, `helpers.js`, `styles.css`. Map field names to what exists.
3. Keep every route working: Home (`#home`, also the default for an empty or unknown hash), Get Started (`#get-started`), Friction Findings (`#report`, with optional `/<run id>/<rule id>` to open that rule's evidence), Methods (`#methods`), Sample Report (`#sample`, no header link: reached only from Home's Sample Report button), Run History (`#history`, from **All Runs** in the run switcher), About (`#about`). Old `#plan` links open Friction Findings; old `#evidence` links (with or without a rule) and `#compare` links redirect to the matching section on Friction Findings. Browser tab titles: "Vettro" (Home), "{Page} · Vettro" elsewhere, "Friction Findings · Vettro" on the report.
4. Use the existing data. Never hard-code a vendor, date or count.
5. Use `GROUP_LABELS` and `GATE_ORDER` from `helpers.js` for every list of gates; never hard-code the order or the words in a component.
6. Take before and after screenshots at 1440 x 900 and 390 x 844 for any visible change.

## 1. Why the page is ordered this way

Orient, then answer, then show the detail: who and when, where the vendor ranks, the verdict, the requirements, then what to do about it.

## 2. Bands at the top (every page)

1. **Header (scrolls away).** Only the logo and tagline: `logo-light.svg` at 220 px wide (its letters at least as tall as "Not Met"), with the tagline **"Can your buyer's AI confirm what your site claims?"** directly below (Inter 400, 16.8/24 px, Slate; one line on desktop, wraps on phones). On desktop the logo links to Home.
2. **Teal navigation band (pinned).** Directly under the logo, a Vettro Teal band (52 px, `--subbar-h`) stays pinned to the top while the logo scrolls away, so the header gets compact on scroll. It holds **Home · Get Started · Friction Findings · Methods**, left to right, and **About** at the right end. Ink text on Teal (9.1:1); the current page is bold with a 3 px Ink underline and `aria-current="page"` (Run History marks Friction Findings). Competition is a section of Friction Findings, never a header link. **Under 768 px:** the band shows a **Menu** button (hamburger icon, `aria-expanded`, `aria-controls="site-menu"`), and tapping the logo also opens the menu (Home is in it). The menu drops down under the band as a white panel listing Home, Get Started, Friction Findings, Methods and About (48 px rows). It closes on choosing an item, Escape, a tap outside, or widening past 767 px; focus returns to whichever trigger opened it.
3. **Run bar.** Directly under the teal band, right-justified, **on Friction Findings and Run History only** (hidden on Home, Get Started, Methods, Sample Report and About):

## 3. Friction Findings page, top to bottom

1. **"On This Page" list.** Links: Verdict · Requirements · Insights · Competition · Evidence · Run Details, in `<nav aria-label="On this page">`. At 1024 px and up it is a **left pane** (200 px wide) that runs the full height of the page. A **Hide** button (chevron icon and the word "Hide", 44 px; screen readers hear "Hide Panel") at the top collapses the pane to a 44 px **Show Panel** button and gives the report the width; the choice is remembered in that browser (`vettro:side-pane:collapsed`). The pane can't be collapsed on narrow screens, where it is a row. Below 1024 px it is a horizontally scrolling row under the Verdict and Ranking panels. Scroll-spy with IntersectionObserver sets `aria-current="location"`; the last section is marked once the page is scrolled to the bottom. Jumps scroll and move focus without changing the route, so nothing re-renders.
1b. **Context lines**, at the top of the page content, right-justified to the edge of the Verdict box and just above it (Friction Findings only): in this order: **"AI Buyer for: {Vendor}"** (bold) with an "Example Run" tag · `{Month D, YYYY, h:mm A}` · the amber dot and "Simulated · Text Only" · two small Slate notes, "Output of an unvalidated prototype. Not yet scored against human labels." and "Vendor pages are public text, used for coursework only." None of these print in the Plan PDF or Full Report. Not in the run bar. On narrow screens they come first, above the panels.
1a. **Report buttons**, at the **bottom of the left pane** (full pane width, stacked). The pane runs the full height of the page: the Hide button and "On This Page" list stay pinned at the top, and these two buttons stay pinned at the bottom (24 px above the window edge) while you scroll: **Generate Full Report** (primary) prints a PDF like the Plan PDF but titled "Full Report", with **every** recommended step and every other gate included as if each were added to the plan, and no Skipped section; it never changes saved decisions. **Customize Report** (secondary) jumps to the Insights section. No note or helper text under them. On narrow screens they follow the section row under the panels.
2. **Verdict and Ranking panels.** Both sit inside one **Mist** container with a **2 px Deep Teal outline** (24 px radius, 20 to 24 px padding; 16 px on phones). Two Midnight Ink boxes side by side, **Verdict on the left (2/3), Ranking on the right (1/3)**, equal height, at 1024 px and up; stacked below that, Verdict first. Each has its title **above** the box in the Label style ("RANKING", "VERDICT"), in Deep Teal: BRAND.md forbids Vettro Teal text on light backgrounds.
   - **Ranking box:** a large rank in the display face ("3rd", "Tied 2nd" or "Not Ranked"), then "of {n} vendors" (or the reason it isn't ranked: "Run at least 2 vendors to compare.", or the vendor's latest run is incomplete or a practice run), then "Ranked by required gates met, then rules met. Ties share a rank." and a Mint "See the Comparison ↓" link when ranked, which jumps to the Competition section. The rank comes from `rankVendors(index)` in `helpers.js`: each vendor's latest run, leaving out the practice vendor (role "practice") and incomplete runs; passes before does-not-pass, then more required gates met, then more rules met; ties share a rank (1, 2, 2, 4). No points or weights. Fewer than 2 qualifying vendors: not ranked.
   - **Verdict box:** the verdict word **"Not Met"** (or "Passes") as an `<h2>` (the page `<h1>` is the title "Friction Findings" at the top left, with the context lines on the right of the same row), off-white, with **no status chip** in the box. "Not Met" and the rank ("Not Ranked") use the **same size, the Heading 1 token (Plus Jakarta Sans 700, 40/48; 32/40 on phones)**: the Display size (56/64) overflows the one-third Ranking box. Then one sentence: "Deciding rule: {Rule Name}." (passing: "Each required gate is backed by a verified quote."). Then a "See Why" disclosure (`aria-expanded`, at the right inner edge) with the buyer's full explanation, unchanged. Then the scoreboard: one row of three figures with 1px `#2B2838` dividers: **Required Met**, **Rules Met**, **Quotes Verified**.
3. **Requirements** (H2 "Requirements"; intro "A vendor passes only when it meets every required gate."). Two group containers: **Required** on a Vettro Teal fill and **Preferred** on a Bright Mint fill (16 px radius, 20 px padding), each with its name and "{x} of {y} met" in Ink. White cards inside (12 px radius), in the **fixed gate order** (Data Handling, Security Cert, Pricing; Integration Docs, Uptime, from `GATE_ORDER` in `helpers.js`): each card is one column in normal flow, top to bottom: the "Deciding Factor" tag (deciding card only), the gate ID ("C1", Slate, tabular figures), the rule title (wraps, never truncated) as a link that opens that rule's card in the Evidence section below (in place, without a reload; its address is `#report/<run>/<rule>`), and its result chip, which sits at the bottom of the card and never wraps. The deciding-factor card keeps its place in the order and is marked only with the 2px `#D92D20` border (an overlay, so the card's size doesn't change) and the tag. No group tag on the cards, and nothing absolutely positioned. **At every width** Preferred sits below Required, each full width, and the cards are a wrapping grid: as many columns of at least 150 px as fit (about 4 on desktop, 3 on tablet, 2 on a phone), and every card in a row is the same height. The "{x} of {y} met" counter stays on one line at the header's right edge. A right-aligned "See the Evidence ↓" link jumps to the Evidence section.
4. **Insights** (H2 "Insights", then its full-width intro). The gates sit in the same **Required** and **Preferred** containers, in the fixed gate order, each as a white card. An unmet required gate shows its name, a red **"Fix First"** tag, "{x} of {y} decided", its result chip, and up to three improvement steps, each with **Add to Plan** and **Skip** (Skip opens the reasons, an optional note, and a **Skip Step** button), then "Why the Buyer Agent Flagged It". **Every other gate** (met, or a Preferred gate) is one row: its name, its result chip (which opens that rule's card in the Evidence section) and an **Add to Plan** button ("Added to Plan · Remove" once added); the choice is saved under the key `gate:<rule id>` in the same review store. Then **Your Plan**: a count badge of items added, "{x} of {y} steps decided", the added steps and added gates (each with Remove), the skipped steps with reasons (with Restore), and **Generate Plan PDF**, disabled until every step has a decision (or, when no gate has steps, until something is added), with its reason text ("1 step still needs a decision.") in **Midnight Ink**. Last, the note "Decisions are saved in this browser only." There is no export button.
5. **Evidence** (H2 "Evidence"; on the next line the intro "Every quote below was checked against the page it cites." with the green "{x} of {y} Quotes Verified" chip at the right end of the same line; on phones the chip drops under the intro), directly under Competition: one fold-out card per rule inside the **Required** and **Preferred** containers, in the fixed gate order (status icon, rule name, quote count, Deciding Factor tag, result chip; no group tag). Open, it lists each quote in IBM Plex Mono with a verified check or the reason it failed, its source page, and the buyer's note (model text). Cards are closed by default.
6. **Run Details.** A native `<details>` "Run Details", closed by default, holding the data-source note ("Real public pages collected for this run."), model calls, tokens, time and estimated cost. No run id, model or provider names, or cost notes. The Information Density card shows only once a definition exists. Evidence cites each quote's page by name ("Trust Center page", from `pageName()` in `helpers.js`), never by file path. The PDFs show vendor and run time, no run id.

## 3a. Competition section (on Friction Findings, directly under Insights)

H2 "Competition" with its full-width explanation line, then one row per vendor (its latest run), columns **Rank · Vendor · Data Handling · Security Cert · Pricing · Integration Docs · Uptime · Result** (the fixed gate order; no per-column group tags). Above the gate headers, a **group header row**: one Vettro Teal "Required" container over the three required columns and one Bright Mint "Preferred" container over the two preferred columns (16 px radius, Ink text). Rows are sorted by the same ranking as the Ranking box (`standings()` in `helpers.js`): ranked vendors by rank ("1st", "Tied 2nd"), then vendors with no complete run, then the practice vendor; Rank shows "—" until at least 2 vendors are ranked. The row for the vendor of the report being viewed has a **Mist** background and a "This Report" tag, so the highlight is never color alone. Each group is a **frame**: a rounded 2 px outline (Teal for Required, Mint for Preferred, the pill colors) from the top of its pill to 12 px below the last row, so the pill sits at the top inside it and the row highlight and dividers show through; Rank, Vendor and Result stay outside. The frames are drawn from the table's own measurements (`placeGroupFrames()` in `app.js`), scroll with their columns, and are cut off where the pinned columns end. When the table is wider than its card, it scrolls sideways inside the card, never the page: **Rank and Vendor stay pinned** (only Vendor under 600 px), a line marks the pinned edge once scrolled, and a white edge fade on the right shows there are more columns.

## 3b. Plan PDF and Full Report

Same terms and order as the page. Top: the logo, title, vendor, run time and run id; then the Required (Teal) and Preferred (Mint) containers, Preferred below Required, with one white card per gate in the fixed order in a wrapping grid (about 5 per row on Letter; each card shows the gate ID, title and chip, Deciding Factor flagged), and section headings kept with what follows them, then "{Verdict} · {x} of {y} required met · {a} of {b} rules met". Then **In the Plan**, in the fixed gate order: a gate with steps shows its result chip, the buyer's note and its numbered steps; a gate added whole is **one line with just its name and result chip**. Then Skipped (Plan PDF only) and the footer.

## 4. Responsive summary

| Width | Header | Run bar | Panels | On this page | Groups |
|---|---|---|---|---|---|
| 1024 and up | logo left, About right | context left, switcher right | side by side, 1:2 | left pane, sticky | stacked, wrapping grid of 150 px+ cards (about 4 columns) |
| 600 to 1023 | same | wraps | stacked | row under the panels | stacked, wrapping grid (about 3 columns) |
| under 600 | logo, tagline below (may wrap), About | context, then "Report Run:" and the switcher on one row | stacked | row, scrolls sideways | stacked, 2 columns |

No horizontal page scroll at 390 px. Touch targets 44 px minimum.

## 5. Motion

Follow section 9 of `BRAND.md`. On first load: the eye-scan loader if loading takes over 300 ms; then reveal the Verdict box, Ranking box, context line and groups with 50 ms steps, once. No replay on in-page jumps or after a decision. Honor `prefers-reduced-motion`.

## 6. Accessibility

One `<header>` (logo), one main `<nav aria-label="Main">` in the teal band, one `<main>`, the "On this page" `<nav>` on Friction Findings; headings in order (h1 page title, h2 sections and the verdict word, h3 groups, h4 gates and cards). Real buttons and links with visible focus (Ink outline on the teal band). Disclosures expose `aria-expanded`. Status is never color alone. Only the contrast pairings in `BRAND.md`.

## 7. Wording

The two gate groups are **Required** and **Preferred** (never "Must-Have" or "Nice-to-Have" in anything a person reads). Use these section names: **Requirements** (not "Rules" or "How It Did, Rule by Rule"), **Insights** (not "What to Fix"), **Evidence** and **Run Details**. The report page is **Friction Findings** (not "Overview"); **Competition** is a section on it, not a page or tab. The header link is **About**. The verdict box says **"Not Met"**. All labels are in Title Case and all body and status text in sentence case, per BRAND.md section 7.

## 8. Out of scope

Do not change data, scoring, quote verification, step rules, the plan PDF logic, or the wording of buyer explanations and steps. Do not add new colors, fonts or status types.

## 8a. Home, Methods, Get Started and Sample Report

- **Home:** a Midnight Ink hero (H1, subhead, **Our Methods** → `#methods`, **Sample Report** → `#sample`, and the note "Every Met or Partial finding is tied to a verified quote from your own public pages."), then short sections in order: The Shortlist Is Being Built Without You; What Vettro's Friction Report Tells You (six cards); How It Works (three numbered cards); Findings You Can Defend in a Meeting (five cards; the fifth says the pre-release review is proposed, not yet in place); Start With One Report, or Keep Checking (two plan cards side by side, stacked under 768 px); FAQ (accordion; id `h-faq`); and a closing Midnight Ink call to action. Every plan and call-to-action button goes to `#get-started`. There is no checkout, payment or sign-up.
- **Prices** are placeholders kept in one place: `PRICES` at the top of `dashboard/app.js`. Change them there only.
- **Methods:** How the Gates Work (four tiles); Required Gates (Teal container) and Preferred Gates (Mint container), one card per gate of the rulebook named by `methods_rulebook` in `index.json` (now `config/rulebooks/regulated_v0.4.yaml`), in rulebook order, built by `methodsModel()` in `helpers.js`. In both containers the cards are an **accordion in two columns** (one column under 600 px): each card is a native `<details>`, closed by default, with the gate name as the toggle and a Deep Teal chevron that turns when open; cards align to the top of their row, so opening one never stretches its neighbour. In the Required container the dealbreakers (knockout gates) are clustered at the top of the left column inside a Bright Mint box labeled **"Dealbreakers"** (12 px radius, 12 px padding, Ink label); the other Required gates fill the right column from the top in rulebook order, and the last few sit under the box so the two columns end at about the same height. The two columns are independent, so opening a card only moves the cards below it in its own column. On phones the box comes first, then the remaining cards. A gate with a rulebook note (which vendors it applies to, or "Required for fintech vendors." on Backup and Recovery) shows it in Slate under the name, open or closed. Opened, a card shows a "Dealbreaker." line for knockout gates, The Question, What the Agent Looks For, Where Vendors Fall Short. There is no hard-coded copy list in `app.js`: the card copy is each rule's `methods` block in the rulebook files in `config/rulebooks/` (`regulated_v0.4.yaml`, the default; `regulated_v0.3.yaml` is the previous version; `baseline_v0.1.yaml` holds the v0.1 rules). It is plain marketing wording, never the buyer's evidence text; edit it there, not in `app.js`. Then What the Ratings Mean (Met, Partial, Not Met, a small note on held fixes, and a second table for the verdicts Passes, Passes With Gaps, Does Not Pass); What the Report Can and Can't Tell You.
- **Get Started** (a front-end demo; nothing is sent, checked or stored):
  - `#get-started`: a Mist "Unlimited Reporting Plan" badge, H1 and intro; then a form column (Your Product card on Mist with a 2 px Deep Teal border; Your Comparisons card with four "Comparison" fields, the first Required, the rest Optional; a note and **Run My Friction Report**, an Ink button with a Bright Mint label, disabled until the product and first comparison have text) beside a dark "What Happens Next" card. Stacks under 960 px.
  - `#get-started/running` (tab title "Report Running · Vettro"): H1, intro, a dark Progress card ("1 of N sites complete", a 1/N teal bar and the eye-scan loader fixed at its right end), the line "Our agents are hard at work. Thank you for your patience.", a "Sites in This Report" card (the product row on Mist with a Teal border; chips Done, Checking Gates, Queued) and a disabled **View Friction Findings**. Set `DEMO_REPORT_READY` in `app.js` to `true` for the teal ready link to Friction Findings.
  - The entered sites live in memory only (no localStorage, no cookies); a direct visit or a reload shows the sample rows yourcompany.com, comparison-one.com, comparison-two.com.
- **Sample Report:** the title, an "Open the PDF" button, one line, a small note ("Run on placeholder rules with a practice-stage setup (Asana). Not the current rulebook."), and the PDF `dashboard/sample/vettro-sample-friction-report-asana.pdf` embedded. No header link.
- No page shows file paths, run ids, model or provider names, or internal notes.

## 9. Removed on purpose: do not reintroduce

| Removed | Instead |
|---|---|
| Reading tip ("Start with the verdict, check the rules, then open the evidence."), its dismiss button, "Show reading tip", the `vettro:report-tip:dismissed` key | Nothing. The page order does the orienting. |
| Info (i) button and its "About and help" menu | The text link **About** in the header |
| "Simulated · text only" pill in the header | The amber dot and words in the run bar's context line |
| Plan tab, its count badge in the nav, the separate Plan page and "Next: Plan →" | **Your Plan** inside Insights; old `#plan` links open Friction Findings |
| Run history tab | **All runs** in the run switcher |
| Run switcher in the header or in the sticky sub-bar | The run bar under the header, right-justified |
| Anything besides the logo and About in the header | Nothing |
| Ranking as a plain line of text | The Ranking box beside the Verdict box |
| "VERDICT" label inside the dark box | The title above the box |
| Status chip in the verdict box ("Failed a must-have") | Nothing: the verdict word and "Deciding rule" sentence carry it |
| "Does not pass" as the verdict box word | "Not Met" |
| "Export review_log.json" button and its "Export them to keep a record" note | Generate Plan PDF only; the export function in app.js is kept but not wired up |
| Transcript (on the Evidence page, then briefly on the Overview) | Nothing: removed as redundant with the Evidence cards and Insights |
| Evidence tab and the separate Evidence page | The Evidence section on Friction Findings, under Insights; old `#evidence` links redirect there |
| "Overview" as the name of the run report tab | "Friction Findings" |
| "Partial · Not Met" (or "Partial · not met") on chips | "Partial" |
| The one-line context strip ("Asana · date · rules · Simulated") in the run bar, and the context lines in the run bar | Three right-justified lines ("AI Buyer for: {Vendor}", date and time, Simulated · Text Only), just above the Verdict box |
| Context lines "{n} rules checked" and "({m} must-have, {k} nice-to-have)" | Nothing: the Requirements groups show the counts |
| Report buttons above the panels, and the note under them ("The full report includes every recommended step…") | Buttons in the left pane, no note |
| Tab bar / sticky sub-bar ("Friction Findings · Competition") and the separate Competition page | No tabs; Competition is a section under Insights; old `#compare` links redirect there |
| Sentence-case labels and headings | Title Case labels (BRAND.md section 7) |
| The sentence "Failed a must-have: {rule}." beside the chip of the same words | The chip, plus "Deciding rule: {rule}." |
| Section index as a row of buttons on desktop | The "On this page" left pane |
| Approve / Reject / Edit on steps | Add to plan / Skip with a reason |
| Must-have and Nice-to-have tags on rule cards | The group containers say it |
| "Must-Have" / "Nice-to-Have" anywhere a person reads (headers, stats, tags, sentences, PDF) | "Required" / "Preferred" from `GROUP_LABELS` |
| "Must-Have · Fix First" tag | "Fix First" |
| Per-column Must-Have / Nice-to-Have tags in the Competition table | The Required / Preferred group header row |
| Deciding-factor card moved to the front of its group; rulebook order (Security Cert, Pricing, Integration Docs, Uptime, Data Handling) | The fixed gate order from `GATE_ORDER`; the deciding card is flagged in place |
| Met gates and Preferred gates as plain text lines in Insights with no plan option | A row with an Add to Plan button |
| Quotes Verified chip beside the Evidence heading | At the right end of the intro line |
| A 660 px (or 760 / 900 px) max-width on paragraphs, lists or hero text | Text fills its card or column |
| Buttons and links in dark cards aligned left (See Why, See the Comparison, Home hero and closing buttons) | Aligned to the card's right inner edge |
| "Questions a CMO Will Ask" | "FAQ" |
| Required / Preferred as pills only above the Competition gate headers | Full-height group frames from the pill to below the last row |
| About as a lone link in the header; logo linking to Friction Findings | The teal navigation band with About at its right end; the logo goes to Home (opens the menu on phones) |
| Friction Findings as the default route | Home is the default |
| Run bar on every page | Run bar on Friction Findings and Run History only |
| Verdict word as the page `<h1>` | "Friction Findings" is the `<h1>`; the verdict word is an `<h2>` |
| Run id, Seller and Buyer model names, cost note in Run Details; run id in Run History and the PDFs; quote sources as file paths; the "not defined yet" Information Density placeholder; "practice vendor for tuning the keyword baseline" | Nothing, or the page name ("Trust Center page") and "a practice vendor" |
| Large boxed stat tiles in the verdict | The one-row scoreboard |
