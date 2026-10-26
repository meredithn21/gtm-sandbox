# Friction Report: new run-report layout

Task for Claude Code. Rebuild the run report page (the Friction Report overview) so it eases the reader in instead of opening on the verdict. This file covers layout, navigation and behavior only. For colors, fonts, status chips, motion, logo and components, follow `BRAND.md` exactly; if the two ever conflict, `BRAND.md` wins for visual values and this file wins for structure.

## 0. Before you start

1. Read `BRAND.md` fully.
2. Inspect the current app (running at http://localhost:8765 in development) and its templates, routes and data model. Do not assume field names below; map them to what exists and tell the user about any gap.
3. Keep every existing page and route working (Evidence, Plan, Competition, Run history, About). This task changes the run report page and the shared header and navigation.
4. Use the existing data. Do not hard-code Asana, dates or counts: everything in examples below is sample content.
5. Take a "before" screenshot at 1440 x 900 and 390 x 844, and an "after" at the same sizes, for the final summary.

## 1. Why

The current page opens straight on a very large "Does not pass" panel. The reader gets the answer before they know what was asked, which vendor, how many rules, or that the run is simulated. The goal is a short, calm path: orient, then verdict, then rules, then evidence and fixes.

## 2. Page order, top to bottom

1. Header (logo, run switcher, page navigation, info menu)
2. Run context strip
3. Reading tip (dismissible)
4. Verdict panel (compact)
5. In-page section index
6. Rules, grouped into Must-haves and Nice-to-haves
7. What to fix
8. Run details (collapsed)

### 2.1 Header

- Left: `logo-light.svg`, at least 96 px wide, linking to the report overview.
- Next to it: **run switcher** button showing "{Vendor} · {Mon D}" with a down caret. It opens a menu listing recent runs (vendor, date and time, verdict chip) and a final link "All runs" that goes to the existing Run history page. The current run is marked. Keyboard: Enter or Space opens, arrows move, Escape closes and returns focus to the button. If there is only one run, still show the button.
- Page navigation (`<nav aria-label="Report pages">`): **Overview** (this page; was "Friction Report"), **Evidence**, **Plan**, **Competition**. The current page has `aria-current="page"` and the Mist background with Deep Teal text, matching the existing "viewing" style in `BRAND.md`.
- **Plan badge:** the current page shows a count badge on Plan with no explanation. Keep the badge but give it a text label via `aria-label` (for example "Plan, 0 fixes approved") and a tooltip. Use the real meaning from the code. If you cannot determine what it counts, keep the current behavior, and list it as an open question in your summary.
- Right: an info button (circle "i" icon, 44 px target, `aria-label="About and help"`) opening a small menu with **About Vettro** and **Show reading tip** (see 2.3). Remove the standalone "About Vettro" link and the "Simulated · text only" pill from the header; the simulated notice moves to the context strip.
- Header is not sticky on mobile. On desktop it may stay sticky if the app already does that.

### 2.2 Run context strip

A slim full-width band under the header (White background, 1px Line bottom border), content aligned to the page container:

`{Vendor} · {Month D, YYYY, h:mm A} · {n} rules checked ({m} must-have, {k} nice-to-have)` then a separator and the simulated notice: an amber dot (`#B86E00`) plus the words "Simulated · text only", per the status rules in `BRAND.md`.

Wraps onto two lines on narrow screens. Small text style (Manrope 15/23). This replaces the small overline inside the old hero.

### 2.3 Reading tip (dismissible)

A short Mist rectangle (12 px radius, padding 14 px 16 px) just under the strip, inside the page container:

> Start with the verdict, check the rules, then open the evidence.

- Left: a small info icon. Right: a dismiss button (X icon, 44 x 44 px target, `aria-label="Dismiss reading tip"`).
- **It stays until the user dismisses it.** No timers, no auto-hide, no hiding on scroll, on navigation, or after a number of visits. It shows on every load of the report page until dismissed.
- On dismiss: remove it, remember the choice in `localStorage` under the key `vettro:report-tip:dismissed` with value `"1"`. If storage is unavailable, wrap access in try/catch and keep the dismissal for the current page session only.
- Restore: the info menu item "Show reading tip" clears the key and shows the tip again.
- Dismiss animation: 150 ms fade then collapse (use motion tokens from `BRAND.md`); no animation under reduced motion. Move focus to the verdict heading after dismissing.
- Mark it up as `<section aria-label="Reading tip">`. Do not use `role="alert"` or `aria-live`.

### 2.4 Verdict panel (compact)

Midnight Ink panel, 24 px radius, at most about 360 px tall on desktop at 1440 wide.

- Overline (Label style, Mint): "Verdict".
- Verdict (Display style, off-white): "Does not pass" or "Passes". This is the page `<h1>`.
- Next to or under it, the status chip in its dark variant: "Failed a must-have" (red) or "Every must-have met" (green).
- One sentence summary, off-white, 19/30: "Failed a must-have: {deciding rule name}." Build it from the data. Do not keep the long paragraph here.
- A disclosure button "See why" (`aria-expanded`, `aria-controls`) that expands the full buyer explanation text that appears in the current hero. It is collapsed by default. The explanation text itself must not be changed.
- Scoreboard: one row of three figures separated by 1px `#2B2838` dividers, not three boxed tiles: "{x} of {y} must-haves met", "{x} of {y} rules met", "{x}/{y} quotes verified" (numbers in Manrope 700, 36/42, off-white; labels Mint 13/19).
- Remove the "Simulated buyer and seller, text only..." footnote from this panel (it lives in the context strip). Keep the sentence "Real public pages collected for this run." in Run details.
- Goal: at 1440 x 900, the header, strip, tip, verdict and the top of the Rules heading are visible without scrolling, so the page visibly continues.

### 2.5 In-page section index

A row of anchor links directly under the verdict panel: **Verdict · Rules · What to fix · Run details**. It marks the section in view with `aria-current="location"` (scroll-spy using IntersectionObserver). On desktop it may stick under the header. On narrow screens it scrolls horizontally instead of wrapping. Style: tag-like links, 44 px high targets, current item Mist with Deep Teal text. Wrap it in `<nav aria-label="On this page">`.

### 2.6 Rules, grouped

Section heading (H2 style): "How it did, rule by rule". Subline: "A vendor passes only when it meets every must-have."

Two group containers:

- **Must-haves:** a rounded rectangle filled with **Vettro Teal** `#4BC6A8`.
- **Nice-to-haves:** a rounded rectangle filled with **Bright Mint** `#8FE3CB`.

Container spec (both): 16 px radius, 20 px padding, 16 px gap between header and cards. Header row: group name (Manrope 700, 18/26, Midnight Ink) on the left and a count on the right ("2 of 3 met", Manrope 600, 14/21, Ink). Text on these fills is Midnight Ink only (9.1:1 on teal, 12.8:1 on mint).

Cards inside each container: white, 12 px radius, 1px Line border, 16 px padding, 12 px gap between cards.
- Rule name (Manrope 700, 18/26, Ink) as a link to that rule's place on the Evidence page (anchor to the rule), Ink text, underline on hover.
- Result chip below it (Met, Partial · not met), per `BRAND.md` status rules.
- The deciding-factor card gets the 2px `#D92D20` border and the "Deciding factor" tag above the rule name.
- Remove the old "Must-have" and "Nice-to-have" tag from each card; the group now says it.
- Order within a group: the deciding-factor rule first, then the original order.
- Card text and chips sit only on white cards. **Never place status chips, Deep Teal text, Slate text or white text directly on the teal or mint fill.**

Layout:
- Desktop (1024 px and up): the two containers sit side by side, widths in proportion to their card counts (for 3 and 2 cards, a 3:2 grid), each with its cards in a single row if they fit, otherwise wrapping to a 2-column card grid.
- Tablet (600 to 1023 px): containers stack, cards in a 2-column grid.
- Phone (under 600 px): containers stack, cards in 1 column, 16 px side gutter.
- If a group has zero rules, hide that container.

Under the groups, a right-aligned "Next: Evidence →" link to the Evidence page (Deep Teal link style).

### 2.7 What to fix

Keep the existing content and behavior (draft fixes, Approve, Reject, Edit, notes, export). Changes:
- Order: must-have fixes first, then nice-to-have, as today.
- Restyle only to match `BRAND.md` (teal Approve button with Ink label, status tags per the key).
- End the section with "Next: Plan →" if a Plan page exists.

### 2.8 Run details

Collapse the existing Run details block (seller, buyer, calls, tokens, time, cost, run ID in IBM Plex Mono, "Real public pages collected for this run.") into a native `<details>` element with summary "Run details". Closed by default. The Information density placeholder card stays if it exists today, inside or directly above Run details.

## 3. Responsive summary

| Width | Header | Strip | Verdict | Groups |
|---|---|---|---|---|
| 1024 and up | one row | one line | scoreboard in one row | side by side |
| 600 to 1023 | logo and info on row 1, nav scrolls on row 2 | wraps to 2 lines | scoreboard wraps to 2 + 1 | stacked, 2-col cards |
| under 600 | logo and info row, run switcher full width, nav scrolls sideways | wraps | scoreboard stacks, 1 column | stacked, 1-col cards |

No horizontal page scroll at 390 px. Touch targets 44 px minimum.

## 4. Motion

Follow section 9 of `BRAND.md`. On first load: if the report is still being produced, show the eye-scan loader with a status line; when ready, reveal in order: verdict, then context strip and groups with 50 ms steps, plays once. Do not replay on in-page anchor jumps. Honor `prefers-reduced-motion`.

## 5. Accessibility

- Landmarks: one `<header>`, `<main>`, two labelled `<nav>`s, headings in order (h1 verdict, h2 sections, h3 only where needed).
- All controls are real buttons or links with visible focus.
- Disclosures expose `aria-expanded`. The run switcher menu has full keyboard support.
- Status is never color alone (icon, word, color).
- Contrast: only the pairings listed in `BRAND.md`.

## 6. Out of scope

Do not change the Evidence, Plan, Competition or Run history pages beyond the shared header. Do not change data, scoring or the wording of buyer explanations and fixes. Do not add new colors, fonts or status types.

## 7. Open questions to report back (do not guess)

1. What does the Plan badge count?
2. Does a Competition page exist today, and should it stay in the nav?
3. Where do runs for the switcher come from (the Run history data), and how many should the menu list?
4. Anything on the current page that this spec drops or moves that you think a user relies on.

## 8. Done when

1. The page follows the order in section 2 at 1440 x 900 and 390 x 844, with before and after screenshots.
2. The reading tip stays across reloads until dismissed, stays dismissed after reload, and can be restored from the info menu. It never hides by itself.
3. Must-haves sit in a teal rounded container, nice-to-haves in a mint one, with white cards inside, and no chips or colored text directly on the fills.
4. The checklist in section 13 of `BRAND.md` passes.
5. Your summary lists what changed, what you improvised, and answers to section 7.
