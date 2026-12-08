# Vettro brand instructions for Claude Code

Follow this file whenever you build or change anything that carries the Vettro brand: web pages, the Vettro Verdict Report, components, emails, slides, docs and exports. If a request conflicts with this file, say so and ask before breaking a rule.

Source of truth: the Vettro brand guidelines canvas (https://claude.ai/artifact/QAwywhJvjSrEDwGuyUo15J), pages 01 Logo, 02 Favicon, 03 Color, 04 Typography, 05 Status indicators, 06 Motion. Tokens below are copied from it. Do not invent values. If something is not defined here, use the nearest defined token and flag the gap in your summary.

To load it automatically, save this file in the repo as `BRAND.md` and add a line `@BRAND.md` to `CLAUDE.md`.

---

## 1. Brand in one paragraph

Vettro is a product that shows whether a vendor's public website gives an AI buyer enough proof to shortlist it. The logo is the wordmark VETTR with the O drawn as a robot head (teal head, visor with two eyes, antenna): the AI buyer is built into the name. The look is calm and evidence-first: mostly quiet ground, Midnight Ink text, teal as the single signal, a geometric sans for titles and a quiet text face for everything people read.

Write the product name as **Vettro** in running text. Never "VETTRO", "vettro" or "Vettr0".

---

## 2. Files and where they go

The brand kit is delivered as a zip. Unpack to:

```
public/
  favicon.svg
  favicon.ico
  apple-touch-icon.png
  icon-192.png
  icon-512.png
  favicon-16.png  favicon-32.png  favicon-48.png
src/assets/brand/
  logo-light.svg        full logo for light backgrounds
  logo-dark.svg         full logo for Midnight Ink
  logo-mono-ink.svg     one color, Midnight Ink
  logo-mono-white.svg   one color, white
  mark-light.svg        robot mark alone, on light
  mark-dark.svg         robot mark alone, on dark
  loader-eye-scan-light.svg / loader-eye-scan-dark.svg   animated eye-scan loader (section 9)
  loader-blink-light.svg / loader-blink-dark.svg         animated antenna blink, under 24 px (section 9)
src/styles/tokens.css   all color, type, status and motion tokens (section 12)
```

Rules for assets:
- Always use these files. Never retype the wordmark in a font, redraw it, trace it from a screenshot, or edit the SVG paths.
- The wordmark has no letter O: the robot head is the O. Do not add one.
- Use `<img src="...svg" alt="Vettro">` for the logo. Give decorative repeats `alt=""`.
- Size the logo by width and let the height follow. The full logo's aspect ratio is 453:100. The mark's is 77:99.

---

## 3. Logo

Pick the file by background:

| Background | File |
|---|---|
| White, Paper, Mist | `logo-light.svg` |
| Midnight Ink | `logo-dark.svg` |
| Vettro Teal | `logo-mono-ink.svg` (never the full-color logo) |
| Single-ink print, stamps, embossing | `logo-mono-ink.svg` or `logo-mono-white.svg` |

- **Clear space:** X = half the height of the capital letters. Keep X clear on every side, including above the antenna. In practice: padding of about 7% of the logo's width.
- **Minimum size:** full logo 96 px wide on screen (25 mm in print). Robot mark alone 16 px wide (6 mm in print). Below the full-logo minimum, switch to the mark.
- **Robot mark alone** is for places where the name is already on the page: avatars, app icons, favicons, a slide corner. It is never a letter inside another word.
- **Do not:** stretch or squash, rotate or tilt, recolor outside the files provided, add shadows, glows or outlines, put the full-color logo on teal, put it on busy photos, retype the name in a font.

---

## 4. Favicon and app icon

The robot head is the favicon. Robot only, no wordmark. Colors are fixed (teal head and eyes, Midnight Ink visor, Paper window) so it holds on dark browser tabs. Do not recolor it for dark mode.

Add to the site `<head>`:

```html
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="theme-color" content="#FAFAFD">
```

Web app manifest icons: `icon-192.png` and `icon-512.png` (mark on a Paper tile).

---

## 5. Color

Five brand colors, each with one job. Everything else is a neutral or a status color.

| Token | Name | Hex | Job |
|---|---|---|---|
| `--vt-teal` | Vettro Teal | `#4BC6A8` | Primary. The robot, buttons, key shapes, highlighted chart series. Also the fill of the Required group container in the report. Always carries Ink text, never white. |
| `--vt-mint` | Bright Mint | `#8FE3CB` | Accent on dark. Overlines, links and highlights on Midnight Ink. Also the fill of the Preferred group container in the report (see Group containers below). |
| `--vt-ink` | Midnight Ink | `#100E19` | All text on light. Dark page and slide ground. |
| `--vt-deep-teal` | Deep Teal | `#0B6B58` | Emphasis on light. Links, labels, pull quotes. Stands in for teal wherever colored text sits on a light background. |
| `--vt-mist` | Mist | `#E7F7F2` | Tint. Panels, callouts, table stripes, code and quote blocks. |

Neutrals (support only, no meaning):

| Token | Hex | Use |
|---|---|---|
| `--vt-white` | `#FFFFFF` | Cards |
| `--vt-paper` | `#FAFAFD` | Page ground |
| `--vt-slate` | `#55535F` | Secondary text, captions |
| `--vt-line` | `#E4E3EA` | Borders, dividers |
| `--vt-line-strong` | `#D4D2DC` | Outlined buttons, inputs |
| `--vt-cloud` | `#F1F0F5` | Quiet panel backdrop |
| `--vt-offwhite` | `#F5F5F5` | Text on Midnight Ink |

Approved text pairings (WCAG 2.x contrast):

| Text on background | Ratio |
|---|---|
| Ink on White | 19.1:1 |
| Ink on Teal | 9.1:1 |
| Mint on Ink | 12.8:1 |
| Deep Teal on White | 6.5:1 |
| Deep Teal on Mist | 5.8:1 |
| Slate on White | 7.5:1 |

**Never:** white text on teal (2.1:1), teal text on white or Paper (2.1:1), a second accent family (no violet, gold or blue), gradients, or new colors invented to fit a mood.

**Group containers (report rules).** The report groups its rules in two rounded rectangles: **Required** gates on a Vettro Teal fill, **Preferred** gates on a Bright Mint fill (16 px radius, 20 px padding). The same two containers appear in Requirements, Insights, Evidence and the Competition table's group header row. **PDF exception (Dec 2026):** in the printed Vendor Report and Improvement Plan the groups sit on a light gray (Cloud) panel with a 4 pt Teal (Required) or Mint (Preferred) accent line on the left, so the red and amber chips carry the color in print. These are the only large teal and mint fills allowed, and they mean "category", never "result". Inside them: Midnight Ink text only, and white cards holding the rule name, its status chip and any flags. Never place status chips, Deep Teal, Slate or white text directly on the teal or mint fill. Layout details are in `REPORT-LAYOUT.md`.

**Gate terms and order.** In anything a person reads, the two groups are **Required** and **Preferred**, never "Must-Have" or "Nice-to-Have" (internal data keys such as `must_have` stay as they are). The labels and the one fixed order live in `GROUP_LABELS` and `GATE_ORDER` in `dashboard/helpers.js`: Required: Data Handling, Security Cert, Pricing; Preferred: Integration Docs, Uptime. Every list, table and PDF uses that order; never reorder by status or by deciding factor.

Rough proportion on a page or slide: Paper and White about 55%, Ink about 22%, Teal about 11%, Mist about 8%, Deep Teal and Mint about 4%.

**Charts:** teal for the series that matters, Ink and Slate for the rest, Mist for bands, Line for gridlines. Status colors are not chart colors.

---

## 6. Status indicators (Vettro Verdict Report)

Three status colors, used only for report results. They sit beside the brand colors and never replace them.

| Status | Meaning | Text | Tint | Solid (dots, bars, borders) | Icon |
|---|---|---|---|---|---|
| Green | Met | `#0F6B36` | `#E3F5EA` | `#2E9E5B` | check |
| Amber | Incomplete, Draft, Simulated | `#8A4A06` | `#FDF0D0` | `#B86E00` | half-filled circle |
| Red | Not Met, Deciding factor, Fix first | `#B3261E` | `#FDE8E6` | `#D92D20` | X (flag for Deciding factor) |

Dark variants (text on tint, for use on Midnight Ink): green `#7FDCA5` on `#14301F`, amber `#F6C760` on `#3A2C0C`, red `#FF9C94` on `#3E1815`.

Rules:
1. **Icon, word and color, always together.** A status is never bare colored text or a dot alone, except the amber dot beside "Simulated · Text Only".
2. **Chip** (results): pill, padding 4px 10px, Inter 600 13/18px, 14px icon with 2px stroke, 6px gap. **Tag** (categories and flags): 6px radius, padding 2px 8px, Inter 600 12/18px.
3. Colored text appears only as the Text shade on its own Tint. Never use the Solid shade for text.
4. Status color is small and contained: chips, tags, one 2px border on a deciding-factor card. Never a page fill, a panel fill, a button, a link or a headline. The verdict is never a chip (see Verdict words below). In the verdict box its words ("Off the Shortlist", "On the Shortlist, With Gaps", "On the Shortlist") are set in off-white on the dark panel; the deciding rule and scoreboard below it carry the detail.
5. Red is for Not Met gate results, the deciding factor and Fix First only (verdicts are never colored). Do not use it for form errors, delete buttons or generic warnings.
6. Teal never means "met". A result is green with a check.
7. No fourth status: no blue info state, no purple, no gold.
8. One result chip per item. Flags such as Deciding factor sit beside it as tags.
9. Labels use Title Case ("Deciding Factor"); see section 7. The partially-met chip says just **"Incomplete"** (it was "Partial" until Dec 2026), never "Incomplete · Not Met" or "Partial · Not Met".

**Verdict words (Dec 2026).** The verdict is never a colored pill: on every page the pill colors mean one gate's result (Met, Incomplete, Not Met). The verdict uses its own shortlist words in plain Ink text (Inter 600): **On the Shortlist**, **On the Shortlist, With Gaps**, **Off the Shortlist** (`verdictLabel()` in `dashboard/helpers.js`; "With Gaps" never breaks across lines). Beside it, the gates Met in each group, in this order: "Dealbreakers 0 of 1 · Other Required 0 of 10 · Preferred 0 of 4" (Inter 400, tabular figures, Ink; `scorecard()`). "Other Required" means the required gates that are not dealbreakers, so the numbers never clash with "Required Met", which counts all required gates. A group with no gates in the run is left out; runs of the original five-rule rulebook show the words only. Display only: scoring, the decision and the ranking are unchanged.

Where each appears in the report:

| Element | Style |
|---|---|
| Rule met | green chip "Met" |
| Rule partially met | amber chip "Incomplete" (never "Incomplete · Not Met") |
| Verdict box | the verdict words ("Off the Shortlist") in the display face, off-white, **no chip** |
| Competition result | the verdict words in Ink text, no chip, with the group counts ("Dealbreakers 0 of 1 · Other Required 0 of 10 · Preferred 0 of 4") |
| Run History, PDF verdict banner, run switcher, Methods verdict table | the verdict words in Ink text, no chip (the PDF's Summary groups carry the counts) |
| Deciding factor | red tag "Deciding Factor" plus 2px `#D92D20` card border |
| Fix first | red tag "Fix First" |
| Draft fix | amber tag "Draft · Needs Marketer Approval" |
| Simulated run | amber dot (`#B86E00`) plus the words "Simulated · Text Only" |
| Required, Preferred | the group containers (Teal, Mint); a category, not a result, and never a tag on a card or column |
| Viewing Now | Mist background, Deep Teal text; navigation state, so brand colors |

---

## 7. Typography

Three families, all free on Google Fonts:

| Role | Family | Weights |
|---|---|---|
| Display and headings | Plus Jakarta Sans | 600, 700 |
| Text and interface | Inter | 400, 500, 600 |
| Data and quotes | IBM Plex Mono | 400, 500 |

```html
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@600;700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap">
```

Stacks: `'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` · `'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` · `'IBM Plex Mono', ui-monospace, monospace`.

Hierarchy (size / line height · letter spacing · color · slide size):

| Level | Font | Size / line | Tracking | Color | Slides |
|---|---|---|---|---|---|
| Display | Plus Jakarta Sans 700 | 56 / 64 | -0.01em | Ink | 50pt |
| Heading 1 | Plus Jakarta Sans 700 | 40 / 48 | -0.01em | Ink | 36pt |
| Heading 2 | Plus Jakarta Sans 700 | 28 / 34 | -0.01em | Ink | 26pt |
| Heading 3 | Inter 600 | 22 / 30 | 0 | Ink | 20pt |
| Pull quote | Inter 600 | 24 / 34 | 0 | Deep Teal | 22pt |
| Body large | Inter 400 | 19 / 30 | 0 | Ink | 18pt |
| Body | Inter 400 | 17 / 27 | 0 | Ink | 16pt |
| Small | Inter 400 | 15 / 23 | 0 | Slate | 14pt |
| Label | Inter 600, caps | 12 / 16 | +0.12em | Deep Teal (Mint on dark) | 12pt |
| Button | Inter 600 | 15 / 20 | 0 | Ink on Teal | 14pt |
| Data | IBM Plex Mono 400 | 13 / 21 | 0 | Ink | 12pt |

Rules:
- Plus Jakarta Sans is for Display, H1 and H2 (28px or larger) and the large figures in the verdict, ranking and price boxes. Heading line height stays between 1.15 and 1.25, with no wide tracking. Everything else is Inter.
- Numbers people compare (gate IDs, counters, scores, prices, dates) use tabular figures (`font-variant-numeric: tabular-nums`). Not on body text, where Inter's tabular setting also widens hyphens.
- **Title Case** for headings, section titles, navigation and tab labels, button labels, dropdown labels, form labels, table headers, tags and chip labels ("Required", "Preferred", "Deciding Factor", "Incomplete", "What to Fix", "How It Did, Rule by Rule", "Run Details"). Capitalize the first and last word and all major words; keep articles, short prepositions and conjunctions (a, an, the, and, or, but, of, in, on, to, by, for, at) lowercase unless first or last; capitalize both parts of hyphenated words. Keep AI, PDF, ID, Vettro, vendor names and run IDs as they are.
- Body copy, helper text, alert and status messages ("1 step still needs a decision."), quoted evidence, buyer explanations, step text and the tagline stay in **sentence case**.
- Write Title Case strings directly. Never use CSS `text-transform: capitalize` (it capitalizes small words). Labels that come from data (rule names, part names) go through the `titleCase` helper in `dashboard/helpers.js` at display time; stored data is not changed.
- All caps only for the Label style (the uppercase is CSS on top of a Title Case string).
- Emphasize with SemiBold (600), not italic. Inter is loaded at 400, 500 and 600 only, so never ask for 700 in the text face.
- Paragraphs, lists and headings fill their card or column: their left and right edges match the cards' edges. No max-width on text (the site owner chose this over the usual 60 to 75 characters per line).
- Quoted evidence, source paths, run IDs and file names are always IBM Plex Mono.
- On dark: off-white `#F5F5F5` text, Bright Mint for small colored text.
- PowerPoint and Word only show these fonts if installed on the viewing computer. Say so when delivering slides or docs.

---

## 8. Components

- **Primary button:** Teal fill, Midnight Ink label (Inter 600 15/20), 10px radius, 44px minimum height, 0 22px padding. Stays teal on dark pages.
- **Secondary button:** White fill, 1px `--vt-line-strong` border, Ink label.
- **Dark button:** Midnight Ink fill, Bright Mint label (Mint on Ink, 12.8:1), same size and radius as the primary button. Used for Request My Free Mini-Score on Get Started.
- **Outline button:** White fill, 2px Deep Teal border, Deep Teal label (6.5:1), same size and radius as the primary button. For repeated actions inside cards on a teal container, where a filled button would be too loud: Add to Plan in Insights. Never a Vettro Teal border or label: teal text on white is 2.1:1, and a teal border disappears on the teal container. Paired actions beside it (Skip, Undo, Restore) are quiet text buttons in Slate with no fill or border, still 44 px tall.
- **Link:** Deep Teal on light, Bright Mint on dark, underline on hover. A link is never green.
- **Card:** White, 1px `--vt-line` border, 16px radius. Panels on Paper use Mist or `--vt-cloud` for contrast.
- **Navigation band:** Vettro Teal, pinned under the logo, Ink text (Inter 500 15/20; 600 for the current page with a 3px Ink underline). On phones a Menu button on the band opens a white dropdown.
- **Verdict container:** the Verdict and Ranking boxes sit in one Mist panel with a 2px Deep Teal outline, 24px radius.
- **Page ground:** Paper. Dark sections: Midnight Ink with a 16 to 24px radius, equal left and right padding, text using the full width between, and buttons or links aligned to the right inner edge (full width on phones).
- **Reading tip:** a Mist rectangle, 12 px radius, with an info icon, one short sentence and a 44 px dismiss button. It never hides by itself: it stays until the user dismisses it, and the choice is remembered in `localStorage`. Offer a way to bring it back.
- **Group container:** see Color, Group containers.
- **Inputs:** 44px minimum height, 1px `--vt-line-strong` border, 10px radius, Inter 15px, a visible label (placeholder is not a label).
- **Code and quote blocks:** Mist background, 10px radius, IBM Plex Mono 13/21, source path in Slate.
- **Radii:** 6px tags, 10px buttons and inputs, 12px inner cards, 16px cards, 24px hero panels, 999px chips.
- **Icons:** inline SVG, 2px round stroke, `currentColor`. No emoji.

---

## 9. Motion

Vettro is calm and evidence-first. Motion confirms and explains; it never decorates. There is one signature move, the **eye-scan loader**. Everything else is short and quiet. Source: guidelines page 06 Motion.

**Signature: eye-scan.** The loading state for any wait. Inside the robot mark, the two eyes converge, sweep left, sweep right and settle, in a 1600 ms loop. Use the supplied files, never re-animate or redraw the mark:

| File | Use |
|---|---|
| `loader-eye-scan-light.svg` | Light backgrounds, mark 24 px wide or more |
| `loader-eye-scan-dark.svg` | Midnight Ink backgrounds (off-white visor) |
| `loader-blink-light.svg` / `loader-blink-dark.svg` | Under 24 px wide: only the antenna ball blinks (2000 ms) |

```html
<span class="vt-loader" role="status">
  <img src="/brand/loader-eye-scan-light.svg" alt="" width="64" height="82">
  <span>Checking 5 rules</span>
</span>
```

- Use an `<img>` so the animation and its reduced-motion fallback stay inside the SVG file.
- Always pair the loader with a short plain-words status line. Never a loader alone.
- Large (64 px wide or more) for page or run level, 24 to 48 px for inline panels, blink variant for buttons and tabs. On a teal button use a one-color Ink mark.
- Lifecycle: show nothing for the first 300 ms. When shown, fade in over 200 ms and keep it up at least 600 ms. When the work ends, let the current sweep finish, settle the eyes (160 ms), fade the loader out (150 ms), then reveal the content.
- Slides and documents never use the eye-scan. Use the still logo or mark.
- The full logo and wordmark never animate. Only the loader mark scans.

**Durations** (tokens in `tokens.css`): instant 100 ms (hover, press, focus), fast 150 ms (chip and tag changes, anything leaving), base 200 ms (default: appearing, expanding, fading in), slow 300 ms (modals, side panels, slide transitions), stagger step 50 ms, scan loop 1600 ms, antenna blink 2000 ms. Pick the nearest token. Do not invent durations.

**Easing** (no springs, no overshoot, no bounce):

| Token | Value | Use |
|---|---|---|
| `--vt-ease-enter` | `cubic-bezier(0.2, 0, 0, 1)` | Things arriving |
| `--vt-ease-exit` | `cubic-bezier(0.4, 0, 1, 1)` | Things leaving |
| `--vt-ease-standard` | `cubic-bezier(0.4, 0, 0.2, 1)` | Changes in place |
| `--vt-ease-scan` | `cubic-bezier(0.45, 0, 0.2, 1)` | The eye-scan only |

**Patterns:**

| Element | Behavior |
|---|---|
| Verdict box | Fade in and rise 4 px, 200 ms, enter. It comes first. |
| Rule cards | Same, in page order, 50 ms steps. Total stagger never exceeds 400 ms (set `--i` from 0 to 7 and no higher). Plays once. |
| Deciding-factor border | The 2 px red border fades in after the cards land, 300 ms, standard |
| Evidence panel | Height and opacity, 200 ms open (enter), 150 ms close (exit) |
| Verified quote | Mist highlight fades in 300 ms, then out 300 ms |
| Button hover and press | `filter: brightness(0.94)` on hover, move down 1 px on press, 100 ms. Do not introduce new hover colors. |
| Approve confirmation | Label cross-fades to a check icon, holds 1200 ms, returns, 150 ms |
| Chip or tag change | Background and text cross-fade, 150 ms |
| Menus, popovers | Fade and 4 px rise in (200 ms), fade out (150 ms) |
| Modals, side panels | 300 ms in, 200 ms out |
| Page changes | Cross-fade only, 200 ms |
| Slides | 300 ms fade between slides, fade builds on click. No wipes, zooms or spins. |

**Rules:**
1. Animate only `opacity` and `transform`. The one exception is the evidence panel's height.
2. Rises and slides are 4 px, never more.
3. Nothing loops on a finished report. A loop means "in progress".
4. Never animate, flash or pulse a status chip. A result is steady.
5. Never animate numbers people read (no count-ups on 2/3 or 19/19).
6. Never delay a click or hide content that is ready.
7. **Reduced motion is mandatory.** Under `prefers-reduced-motion: reduce`: eye-scan becomes eyes at rest with a 2000 ms opacity pulse (already built into the loader SVGs), reveals become a 100 ms fade with no rise and no stagger, panels and modals open instantly, slides cut.
8. Meaning is never carried by motion alone.

---

## 10. Dark mode

Ground Midnight Ink, text `#F5F5F5`, small colored text Bright Mint, dividers 1px `#2B2838` (used in the guidelines' dark report banner). Use `logo-dark.svg`. Status chips switch to their dark pairs (section 6). The favicon does not change.

---

## 11. Accessibility checklist

- Respect `prefers-reduced-motion` everywhere (section 9).
- Text contrast 4.5:1 minimum (3:1 only at 24px and above). Use only the approved pairings in section 5 and the status pairs in section 6.
- Touch targets 44px minimum.
- Real `<button>`, `<a href>`, `<input>` with `<label>`. Never `role` and `onClick` on a div or span.
- Icon-only buttons get `aria-label`. Decorative SVG gets `aria-hidden="true"`.
- Status is never color alone: icon and word always present.
- Visible focus on every interactive element (2px Deep Teal outline, 2px offset on light; Mint on dark).
- Layouts work at phone width (390px) with a 16px side gutter and no horizontal page scroll.

---

## 12. tokens.css

```css
:root {
  /* brand */
  --vt-teal: #4BC6A8;
  --vt-mint: #8FE3CB;
  --vt-ink: #100E19;
  --vt-deep-teal: #0B6B58;
  --vt-mist: #E7F7F2;

  /* neutrals */
  --vt-white: #FFFFFF;
  --vt-paper: #FAFAFD;
  --vt-slate: #55535F;
  --vt-line: #E4E3EA;
  --vt-line-strong: #D4D2DC;
  --vt-cloud: #F1F0F5;
  --vt-offwhite: #F5F5F5;

  /* status, light */
  --vt-met-text: #0F6B36;   --vt-met-tint: #E3F5EA;   --vt-met-solid: #2E9E5B;
  --vt-part-text: #8A4A06;  --vt-part-tint: #FDF0D0;  --vt-part-solid: #B86E00;
  --vt-fail-text: #B3261E;  --vt-fail-tint: #FDE8E6;  --vt-fail-solid: #D92D20;

  /* type */
  --vt-font-display: 'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  --vt-font-text: 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  --vt-font-mono: 'IBM Plex Mono', ui-monospace, monospace;

  /* radii */
  --vt-radius-tag: 6px;
  --vt-radius-control: 10px;
  --vt-radius-card: 16px;
  --vt-radius-hero: 24px;

  /* motion */
  --vt-dur-instant: 100ms;
  --vt-dur-fast: 150ms;
  --vt-dur-base: 200ms;
  --vt-dur-slow: 300ms;
  --vt-dur-stagger: 50ms;
  --vt-dur-scan: 1600ms;
  --vt-dur-blink: 2000ms;
  --vt-ease-enter: cubic-bezier(0.2, 0, 0, 1);
  --vt-ease-exit: cubic-bezier(0.4, 0, 1, 1);
  --vt-ease-standard: cubic-bezier(0.4, 0, 0.2, 1);
  --vt-ease-scan: cubic-bezier(0.45, 0, 0.2, 1);
}

/* status, dark: apply on any Midnight Ink surface */
.vt-dark {
  --vt-met-text: #7FDCA5;   --vt-met-tint: #14301F;
  --vt-part-text: #F6C760;  --vt-part-tint: #3A2C0C;
  --vt-fail-text: #FF9C94;  --vt-fail-tint: #3E1815;
}

body {
  margin: 0;
  background: var(--vt-paper);
  color: var(--vt-ink);
  font: 400 17px/27px var(--vt-font-text);
}

.vt-chip {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 4px 10px; border-radius: 999px;
  font: 700 13px/18px var(--vt-font-text); white-space: nowrap;
}
.vt-tag {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 8px; border-radius: var(--vt-radius-tag);
  font: 700 12px/18px var(--vt-font-text); white-space: nowrap;
}
.vt-met  { background: var(--vt-met-tint);  color: var(--vt-met-text); }
.vt-part { background: var(--vt-part-tint); color: var(--vt-part-text); }
.vt-fail { background: var(--vt-fail-tint); color: var(--vt-fail-text); }
.vt-neutral { background: var(--vt-line); color: var(--vt-ink); }

.vt-btn {
  display: inline-flex; align-items: center; min-height: 44px;
  padding: 0 22px; border-radius: var(--vt-radius-control);
  background: var(--vt-teal); color: var(--vt-ink);
  font: 700 15px/20px var(--vt-font-text); border: 0; cursor: pointer;
}
.vt-btn-secondary {
  background: var(--vt-white); border: 1px solid var(--vt-line-strong);
}
.vt-card {
  background: var(--vt-white); border: 1px solid var(--vt-line);
  border-radius: var(--vt-radius-card);
}

/* motion */
.vt-btn {
  transition: filter var(--vt-dur-instant) var(--vt-ease-standard),
              transform var(--vt-dur-instant) var(--vt-ease-standard);
}
.vt-btn:hover { filter: brightness(0.94); }
.vt-btn:active { transform: translateY(1px); }
.vt-chip, .vt-tag {
  transition: background-color var(--vt-dur-fast) var(--vt-ease-standard),
              color var(--vt-dur-fast) var(--vt-ease-standard);
}
/* reveal: set style="--i:0" to "--i:7" on siblings, never higher */
.vt-reveal {
  animation: vt-reveal var(--vt-dur-base) var(--vt-ease-enter) both;
  animation-delay: calc(var(--i, 0) * var(--vt-dur-stagger));
}
@keyframes vt-reveal {
  from { opacity: 0; transform: translateY(4px); }
  to   { opacity: 1; transform: none; }
}
.vt-loader { display: inline-flex; align-items: center; gap: 12px; }

@media (prefers-reduced-motion: reduce) {
  .vt-reveal { animation: vt-fade 100ms linear both; animation-delay: 0s; }
  @keyframes vt-fade { from { opacity: 0; } to { opacity: 1; } }
  .vt-btn, .vt-chip, .vt-tag { transition: none; }
  .vt-btn:active { transform: none; }
}
```

If the project uses Tailwind v4, mirror the same values in `@theme` (for example `--color-teal: #4BC6A8;`, `--font-display: 'Plus Jakarta Sans', system-ui, sans-serif;`) and keep the token names above as the single source.

---

## 13. Before you finish any UI or document

Check each of these and fix before reporting done:
1. Logo comes from the supplied files, correct variant for its background, clear space and minimum size respected.
2. Only the five brand colors, the listed neutrals and the three status colors appear. Search the diff for any other hex value.
3. No white text on teal, no teal text on light backgrounds.
4. Plus Jakarta Sans only for titles and large figures at 28px and above. Everything else Inter or IBM Plex Mono.
5. Every status shows icon, word and color, in a chip or tag, using Text on Tint.
6. Buttons are teal with Ink labels and at least 44px tall.
7. Favicon links are in the head and the files exist in `public/`.
8. Checked at 390px wide and at desktop width.
9. Motion: any wait over 300 ms uses the eye-scan loader (or blink variant) with a status line; only duration and easing tokens are used; only opacity and transform animate; reduced motion is handled; no status chip animates.
10. In your summary, list any place you had to improvise because this file was silent.

## 14. Not defined yet

Tell the user instead of guessing: brand voice and writing tone, photography and illustration style, a motion intro or logo animation, social media templates, email layout, and a trademark check on the name and mark (concepts have not been trademark-checked).
