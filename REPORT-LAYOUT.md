# Friction Report: run-report (Overview) layout

The current layout of the Overview page and the shared header and navigation. This file covers layout, navigation and behavior only. For colors, fonts, status chips, motion, logo and components, follow `BRAND.md` exactly; if the two ever conflict, `BRAND.md` wins for visual values and this file wins for structure.

This file describes the page **as built**. Earlier versions asked for things that have since been removed on purpose. Section 9 lists them: do not bring them back unless the user asks.

## 0. Before you change anything

1. Read `BRAND.md` fully.
2. Inspect the running app (`python -m http.server 8765 -d dashboard`, then http://localhost:8765) and `dashboard/app.js`, `helpers.js`, `styles.css`. Map field names to what exists.
3. Keep every route working: Overview (`#report`), Evidence (`#evidence`, with optional `/<run id>/<rule id>`), Competition (`#compare`), Run history (`#history`), About (`#about`). Old `#plan` links redirect to the Overview.
4. Use the existing data. Never hard-code a vendor, date or count.
5. Take before and after screenshots at 1440 x 900 and 390 x 844 for any visible change.

## 1. Why the page is ordered this way

Orient, then answer, then show the detail: who and when, where the vendor ranks, the verdict, the requirements, then what to do about it.

## 2. Bands at the top (every page)

1. **Header (not sticky).** Only two things: on the left, `logo-light.svg` at 160 px wide, linking to the Overview, with the tagline **"Get shortlisted by AI buyers."** directly below it (a separate text element outside the logo's clear space; Manrope 400, 14 px, Slate; one line at desktop widths, may wrap on phones); on the right, a text link **About** (44 px target, `aria-current="page"` on the About view). About 20 px padding above, 16 px below, minimum band height about 104 px.
2. **Sub-bar (the only sticky band).** Only the tabs **Overview · Evidence · Competition**, in `<nav aria-label="Report pages">`. Active tab: `aria-current="page"`, Mist background, Deep Teal text. Nothing else goes in the sub-bar.
3. **Run bar.** Directly under the sub-bar. Left: the context line (Overview only): `{Vendor} · {Month D, YYYY, h:mm A} · {n} rules checked ({m} must-have, {k} nice-to-have)`, a separator, then the amber dot and "Simulated · Text Only". Right, right-justified: the visible label **"Report Run:"** (a real `<label>` for the switcher button; Manrope 600, 15 px, Ink), then the **run switcher** button "{Vendor} · {Mon D}" with a caret. It opens a menu of the 5 most recent runs (vendor, date and time, verdict chip, "Viewing Now" on the current run) and a final **All Runs** link to Run History. Keyboard: Enter, Space or ArrowDown opens; arrows, Home, End move; Escape closes and returns focus to the button. On other pages the run bar holds only the switcher. On phones the label and switcher share a full-width row under the context line.

## 3. Overview page, top to bottom

1. **"On This Page" list.** Links: Verdict · Requirements · Insights · Transcript · Run Details, in `<nav aria-label="On this page">`. At 1024 px and up it is a **left pane** (about 184 px wide) that stays in view under the sub-bar. Below 1024 px it is a horizontally scrolling row under the Ranking and Verdict panels. Scroll-spy with IntersectionObserver sets `aria-current="location"`; the last section is marked once the page is scrolled to the bottom. Jumps scroll and move focus without changing the route, so nothing re-renders.
2. **Ranking and Verdict panels.** Two Midnight Ink boxes side by side, **Ranking on the left (1/3), Verdict on the right (2/3)**, equal height, at 1024 px and up; stacked below that. Each has its title **above** the box in the Label style ("RANKING", "VERDICT"), in Deep Teal: BRAND.md forbids Vettro Teal text on light backgrounds.
   - **Ranking box:** a large rank in the display face ("3rd", "Tied 2nd" or "Not Ranked"), then "of {n} vendors" (or the reason it isn't ranked: "Run at least 2 vendors to compare.", or the vendor's latest run is incomplete or a practice run), then "Ranked by must-haves met, then rules met. Ties share a rank." and a Mint "See the Comparison →" link when ranked. The rank comes from `rankVendors(index)` in `helpers.js`: each vendor's latest run, leaving out the practice vendor (role "practice") and incomplete runs; passes before does-not-pass, then more must-haves met, then more rules met; ties share a rank (1, 2, 2, 4). No points or weights. Fewer than 2 qualifying vendors: not ranked.
   - **Verdict box:** the verdict word **"Not Met"** (or "Passes") as the page `<h1>`, off-white, with **no status chip** in the box. "Not Met" and the rank ("Not Ranked") use the **same size, the Heading 1 token (Michroma 40/48; 32/40 on phones)**: the Display size (56/64) overflows the one-third Ranking box. Then one sentence: "Deciding rule: {Rule Name}." (passing: "Each must-have is backed by a verified quote."). Then a "See Why" disclosure (`aria-expanded`) with the buyer's full explanation, unchanged. Then the scoreboard: one row of three figures with 1px `#2B2838` dividers: must-haves met, rules met, quotes verified.
3. **Requirements** (H2 "Requirements"; subline "A vendor passes only when it meets every must-have."). Two group containers: **Must-Haves** on a Vettro Teal fill and **Nice-to-Haves** on a Bright Mint fill (16 px radius, 20 px padding), each with its name and "{x} of {y} met" in Ink. White cards inside (12 px radius): the rule name as a link to that rule on the Evidence page (`#evidence/<run>/<rule>`), and its result chip. The deciding-factor card comes first, with the 2px `#D92D20` border and the "Deciding Factor" tag. No Must-Have or Nice-to-Have tag on the cards. Desktop: the groups sit side by side in proportion to their card counts; tablet: stacked, 2-column cards; phone: stacked, 1 column. A right-aligned "Next: Evidence →" link follows.
4. **Insights** (H2 "Insights"). Up to three improvement steps per unmet must-have gate, each with **Add to Plan** and **Skip** (Skip opens the reasons, an optional note, and a **Skip Step** button). Then the list of met gates ("No steps needed") and nice-to-haves ("Status only"). Then **Your Plan**: a count badge of steps added, "{x} of {y} steps decided", the added steps (with Remove), the skipped steps with reasons (with Restore), and **Generate Plan PDF**, disabled until every step has a decision, with its reason text ("1 step still needs a decision.") in **Midnight Ink**. Last, the note "Decisions are saved in this browser only." There is no export button.
5. **Transcript** (H2 "Transcript"), directly under Insights: one fold-out row per rule (rule name and result chip), each holding what the buyer asked, what the seller answered, the buyer's judgment and any follow-up (model text), and the passages the seller saw. Moved here unchanged from the Evidence page; rows are closed by default, as they were there.
6. **Run Details.** The Information Density card, then a native `<details>` "Run Details", closed by default, holding the data-source note ("Real public pages collected for this run."), seller, buyer, calls, tokens, time, cost and the run id in IBM Plex Mono.

## 4. Responsive summary

| Width | Header | Sub-bar | Run bar | Panels | On this page | Groups |
|---|---|---|---|---|---|---|
| 1024 and up | logo left, About right | tabs, sticky | context left, switcher right | side by side, 1:2 | left pane, sticky | side by side |
| 600 to 1023 | same | same | wraps | stacked | row under the panels | stacked, 2-col cards |
| under 600 | logo, tagline below (may wrap), About | tabs scroll sideways | context, then "Report Run:" and the switcher on one row | stacked | row, scrolls sideways | stacked, 1-col cards |

No horizontal page scroll at 390 px. Touch targets 44 px minimum.

## 5. Motion

Follow section 9 of `BRAND.md`. On first load: the eye-scan loader if loading takes over 300 ms; then reveal the Verdict box, Ranking box, context line and groups with 50 ms steps, once. No replay on in-page jumps or after a decision. Honor `prefers-reduced-motion`.

## 6. Accessibility

One `<header>`, one `<main>`, two labelled `<nav>`s (Report pages, On this page); headings in order (h1 verdict, h2 sections, h3 groups and gates, h4 inside Your Plan). Real buttons and links with visible focus. Disclosures expose `aria-expanded`. Status is never color alone. Only the contrast pairings in `BRAND.md`.

## 7. Wording

Use these section names: **Requirements** (not "Rules" or "How It Did, Rule by Rule"), **Insights** (not "What to Fix"), **Transcript** and **Run Details**. The tabs are **Overview**, **Evidence**, **Competition**. The header link is **About**. The verdict box says **"Not Met"**. All labels are in Title Case and all body and status text in sentence case, per BRAND.md section 7.

## 8. Out of scope

Do not change data, scoring, quote verification, step rules, the plan PDF logic, or the wording of buyer explanations and steps. Do not add new colors, fonts or status types.

## 9. Removed on purpose: do not reintroduce

| Removed | Instead |
|---|---|
| Reading tip ("Start with the verdict, check the rules, then open the evidence."), its dismiss button, "Show reading tip", the `vettro:report-tip:dismissed` key | Nothing. The page order does the orienting. |
| Info (i) button and its "About and help" menu | The text link **About** in the header |
| "Simulated · text only" pill in the header | The amber dot and words in the run bar's context line |
| Plan tab, its count badge in the nav, the separate Plan page and "Next: Plan →" | **Your plan** inside Insights; old `#plan` links open the Overview |
| Run history tab | **All runs** in the run switcher |
| Run switcher in the header or in the sticky sub-bar | The run bar under the sub-bar, right-justified |
| Anything besides the logo and About in the header | Nothing |
| Ranking as a plain line of text | The Ranking box beside the Verdict box |
| "VERDICT" label inside the dark box | The title above the box |
| Status chip in the verdict box ("Failed a must-have") | Nothing: the verdict word and "Deciding rule" sentence carry it |
| "Does not pass" as the verdict box word | "Not Met" |
| "Export review_log.json" button and its "Export them to keep a record" note | Generate Plan PDF only; the export function in app.js is kept but not wired up |
| Transcript section on the Evidence page | Transcript on the Overview, under Insights |
| Sentence-case labels and headings | Title Case labels (BRAND.md section 7) |
| The sentence "Failed a must-have: {rule}." beside the chip of the same words | The chip, plus "Deciding rule: {rule}." |
| Section index as a row of buttons on desktop | The "On this page" left pane |
| Approve / Reject / Edit on steps | Add to plan / Skip with a reason |
| Must-have and Nice-to-have tags on rule cards | The group containers say it |
| Large boxed stat tiles in the verdict | The one-row scoreboard |
