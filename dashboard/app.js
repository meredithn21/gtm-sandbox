// Reads saved runs from data/ and renders the Vettro Verdict Report, a Vettro feature. No build step, no framework.
// Review decisions are kept in this browser (localStorage).
// Display helpers (rule names, status chips, the deciding rule) live in helpers.js.

const {
  GROUP_LABELS, GATE_ORDER, byGateOrder, scopeIndex, methodsModel, pageName, siteName, titleCase, ruleName, ruleStatus, decidingRule, verdictLabel, scorecard, quoteCounts, decidingSentence, runCounts, parseRoute,
  SKIP_REASONS, gateKey, stepDecision, reviewProgress, canGeneratePlan, planModel, ruleGroups, verdictSummary, ordinal, money, rankVendors, standings,
} = window.Dash;

const REVIEW_KEY = "gtm-sandbox-reviews";
// The first view is the default route. "sample", "history" and "settings" have no header link: Home, the run switcher and a direct address reach them.
// "about" and "faq" are linked from the footer only.
const VIEWS = ["home", "get-started", "report", "methods", "sample", "history", "about", "faq", "live", "settings"];
const PAGE_TITLES = { home: "Vettro", "get-started": "Get Started · Vettro", report: "Vettro Verdict", methods: "Methods · Vettro",
  sample: "Sample Report · Vettro", history: "Run History · Vettro", about: "About Vettro", faq: "FAQ · Vettro", live: "Live Test · Vettro", settings: "Live Test · Vettro" };
// Placeholder prices: change them here and every price and button on the site follows.
const PRICES = { oneTime: "$5,000", monthly: "$1,000", founding: "$500" };  // pricing model v2: tailored audit, monitoring list price, founding rate
const SAMPLE_PDF = "sample/vettro-sample-friction-report-asana.pdf";
const RECENT_RUNS = 5;  // runs listed in the run switcher; "All Runs" opens Run History

let INDEX = null;
let animateNow = true;  // reveal motion plays once per page visit, not on every re-render after a decision
let currentRunId = null;
const reports = {};

const app = document.getElementById("app");
const homeLink = document.getElementById("home-link");
const switchBtn = document.getElementById("run-switcher");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const when = (iso) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

// Icons: inline SVG, 2px round stroke, currentColor (BRAND.md section 8). Always paired with words.
const ICON_PATHS = {
  check: '<path d="M3.5 8.5l3 3 6-7"/>',
  x: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
  half: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 0 0 0 11z" fill="currentColor" stroke="none"/>',
  dash: '<path d="M4.5 8h7"/>',
  flag: '<path d="M4 14V2.5M4 3h7.5l-2 3 2 3H4"/>',
  circle: '<circle cx="8" cy="8" r="5.5"/>',
  skip: '<path d="M12.5 5.5a5 5 0 1 0 0.5 4.5M12.5 2.5v3h-3"/>',
  caret: '<path d="M4 6l4 4 4-4"/>',
  chevronLeft: '<path d="M10 4l-4 4 4 4"/>',
  chevronRight: '<path d="M6 4l4 4-4 4"/>',
  clock: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.2l2 1.3"/>',
  info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.2v3.8M8 5h.01"/>',
};
const icon = (name) => `<svg class="ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name]}</svg>`;
const STATUS_ICON = { met: "check", partial: "half", "not-met": "x", none: "dash" };

function chip(kind, iconName, label) {
  // Where a narrow card makes a chip wrap, "Not Met" stays together and the break falls after the dot.
  return `<span class="chip chip-${kind}">${icon(iconName)}${esc(label).replace("Not Met", "Not&nbsp;Met")}</span>`;
}
function statusChip(rule) {
  const s = ruleStatus(rule);
  return chip(s.key, STATUS_ICON[s.key], s.label);
}
// The verdict in plain Ink words, never a colored pill: the pill colors mean one gate's result only.
// Beside it, the gates Met in each group ("Dealbreakers 0 of 1"); original five-rule runs show the words only.
// "With Gaps" stays together, so a long verdict breaks after the comma.
const verdictHtml = (decision) => esc(verdictLabel(decision)).replace("With Gaps", "With&nbsp;Gaps");
const verdictText = (decision) => `<span class="verdict-text">${verdictHtml(decision)}</span>`;
function verdictResult(run, decision, layout = "stack") {
  const card = scorecard(run);
  const counts = card ? `<span class="verdict-counts">${card.map((g) => `<span>${esc(g.text)}</span>`).join("")}</span>` : "";
  return `<span class="verdict-result verdict-result-${layout}">${verdictText(decision)}${counts}</span>`;
}
// Vendors are ranked and compared only against vendors run on the same rulebook as this report.
const rulebookOf = (runId) => INDEX.runs.find((x) => x.run_id === runId)?.rulebook || null;
const scopedIndex = (runId) => scopeIndex(INDEX, rulebookOf(runId));
const decidingFlag = `<span class="tag tag-fail">${icon("flag")}Deciding Factor</span>`;

// Browser storage can be missing or blocked (private windows, cleared data), so every access is guarded.
function loadReviews() {
  try { return JSON.parse(localStorage.getItem(REVIEW_KEY)) || {}; } catch { return {}; }
}
function saveReviews(all) {
  try { localStorage.setItem(REVIEW_KEY, JSON.stringify(all)); return true; } catch { return false; }
}

async function getJSON(path) {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

async function getReport(runId) {
  if (!reports[runId]) {
    const entry = INDEX.runs.find((r) => r.run_id === runId);
    reports[runId] = await getJSON(`data/${entry.file}`);
  }
  return reports[runId];
}

// ---------- Vettro Verdict (run report): orient, then verdict, then rules, fixes and evidence (REPORT-LAYOUT.md) ----------

const longWhen = (iso) => {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${date}, ${time}`;
};
const shortDate = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Context lines: right-aligned at the top of the page, just above the Verdict box; Vettro Verdict only.
function contextBlock(r, animate) {
  return `
    <div class="context-block strip-inner${animate ? " vt-reveal" : ""}" style="--i:2">
      <span><strong>AI Buyer for: ${esc(r.vendor)}</strong> <span class="tag">Example Run</span></span>
      <span>${esc(longWhen(r.timestamp))}</span>
      <span class="sim"><span class="sim-dot" aria-hidden="true"></span>Simulated · Text Only</span>
    </div>`;
}

// Verdict and ranking: two Midnight Ink panels side by side (Verdict left, 2:1), each titled above its box.
function rankPanel(r, animate) {
  const rank = rankVendors(scopedIndex(r.run_id));
  const me = rank.ranked ? rank.entries.find((e) => e.folder === r.vendor_folder) : null;
  let big, line;
  if (!rank.ranked) { big = "Not Ranked"; line = "Run at least 2 vendors to compare."; }
  else if (!me) { big = "Not Ranked"; line = `${esc(r.vendor)}'s latest run is incomplete or a practice run.`; }
  else {
    big = `${me.tied ? "Tied " : ""}${ordinal(me.rank)}`;
    line = `of ${rank.total} vendors${me.run_id === r.run_id ? "" : `, based on ${esc(r.vendor)}'s latest run`}`;
  }
  return `
  <section class="panel rank-panel" aria-labelledby="h-rank">
    <p class="label panel-label" id="h-rank">Ranking</p>
    <div class="dark-box rank-box${animate ? " vt-reveal" : ""}" style="--i:1">
      <p class="rank-num">${big}</p>
      <p class="rank-of">${line}</p>
      <p class="rank-how">${rank.byScore
        ? "Ranked by verdict, dealbreakers met, then required score. Ties share a rank."
        : "Ranked by required gates met, then rules met. Ties share a rank."}</p>
      ${me ? `<a class="dark-link" href="#sec-competition" data-jump="sec-competition">See the Comparison ↓</a>` : ""}
    </div>
  </section>`;
}

function verdictPanel(r, animate) {
  const v = r.verdict;
  const q = quoteCounts(r.rules);
  const s = verdictSummary(r);
  return `
  <section class="panel verdict-panel" aria-labelledby="h-hero">
    <p class="label panel-label">Verdict</p>
    <div class="dark-box verdict${animate ? " vt-reveal" : ""}" style="--i:0">
      <h2 id="h-hero" class="headline" tabindex="-1">${verdictHtml(v.decision)}</h2>
      <p class="lede">${esc(s.sentence)}</p>
      <button type="button" class="see-why" aria-expanded="false" aria-controls="why-text">See Why ${icon("caret")}</button>
      <div id="why-text" class="why-text" hidden><p>${esc(decidingSentence(r))}</p></div>
      <ul class="scoreboard">
        <li><span class="num">${v.must_have_coverage.met} of ${v.must_have_coverage.total}</span><span class="lbl">Required Met</span></li>
        ${v.required_score !== undefined && v.required_score !== null
          ? `<li><span class="num">${Math.round(v.required_score * 100)}%</span><span class="lbl">Required Score</span></li>`
          : `<li><span class="num">${v.rule_coverage.met} of ${v.rule_coverage.total}</span><span class="lbl">Rules Met</span></li>`}
        <li><span class="num">${q.verified}/${q.total}</span><span class="lbl">Quotes Verified</span></li>
      </ul>
    </div>
  </section>`;
}

const SECTIONS = [["sec-verdict", "Verdict"], ["sec-rules", "Requirements"], ["sec-fix", "Insights"], ["sec-competition", "Competition"], ["sec-evidence", "Evidence"], ["sec-details", "Run Details"]];
// "On this page": a left pane on desktop, a compact row under the verdict on narrow screens.
function sectionIndex() {
  return `
  <nav class="section-index" aria-label="On this page">
    <p class="label toc-label">On This Page</p>
    <ul>${SECTIONS.map(([id, label]) => `<li><a href="#${id}" data-jump="${id}">${label}</a></li>`).join("")}</ul>
  </nav>`;
}

// Jumps stay on this page: they scroll and move focus without changing the route, so nothing re-renders or replays.
let spy = null;
let spyAtBottom = null;
function wireSectionIndex() {
  const links = [...app.querySelectorAll(".section-index a")];
  const mark = (id) => links.forEach((a) => (a.dataset.jump === id ? a.setAttribute("aria-current", "location") : a.removeAttribute("aria-current")));
  app.querySelectorAll("a[data-jump]").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    mark(a.dataset.jump);
    const target = document.getElementById(a.dataset.jump);
    target.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
    const heading = target.querySelector(".run-details summary") || target.querySelector("h1, h2");
    if (heading) {
      if (!heading.matches("summary")) heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    }
  }));
  if (spy) spy.disconnect();
  if (spyAtBottom) window.removeEventListener("scroll", spyAtBottom);
  mark(SECTIONS[0][0]);
  // The last section is short, so it can never reach the observed band: mark it once the page is scrolled to the end.
  const atBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
  spyAtBottom = () => { if (atBottom()) mark(SECTIONS[SECTIONS.length - 1][0]); };
  window.addEventListener("scroll", spyAtBottom, { passive: true });
  spy = new IntersectionObserver((entries) => {
    if (atBottom()) return spyAtBottom();
    const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
    if (seen.length) mark(seen[0].target.id);
  }, { rootMargin: "-30% 0px -60% 0px" });
  SECTIONS.forEach(([id]) => { const el = document.getElementById(id); if (el) spy.observe(el); });
}

// A Required (teal) or Preferred (mint) container: its label, "{x} of {y} met", then white cards inside.
// Dealbreakers in the rulebook that weren't checked for this vendor: a pack for another industry (healthcare
// for a fintech vendor), or a gate the run marked as not applying. Each reason is the gate's Methods note.
function dealbreakNote(r) {
  const book = (INDEX.rulebooks || {})[r.rulebook?.path] || [];
  const checked = new Set(r.rules.map((x) => x.rule_id));
  const skipped = book.filter((x) => x.knockout && !checked.has(x.id));
  if (!skipped.length) return "";
  const why = (x) => {
    const note = (x.methods?.note || "").replace(/^Applies to /, "").replace(/\.$/, "");
    return note ? ` (only for ${esc(note)})` : "";
  };
  const items = skipped.map((x) => `${esc(titleCase(x.name))}${why(x)}`);
  const list = items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : items[0];
  const n = skipped.length;
  return `<p class="group-foot">${n} more ${n === 1 ? "dealbreaker doesn't" : "dealbreakers don't"} apply to ${esc(r.vendor)}: ${list}.</p>`;
}
const withFoot = (kind, r) => (kind === "dealbreak" ? dealbreakNote(r) : "");

function groupShell(kind, id, rules, inner, attrs = "") {
  const met = rules.filter((x) => x.met).length;
  return `
    <section class="group group-${kind}" aria-labelledby="${id}"${attrs}>
      <div class="group-head"><h3 id="${id}">${groupLabel(kind)}</h3><span class="group-count">${met} of ${rules.length} met</span></div>
      ${inner}
    </section>`;
}

// The page's rules split into the two groups, each in the canonical gate order.
const splitRules = (r) => ({ must: byGateOrder(r.rules.filter((x) => x.must_have)), nice: byGateOrder(r.rules.filter((x) => !x.must_have)) });
// The groups as shown on the report and in the PDF: Dealbreakers (knockout gates) in their own box above
// the other Required gates, as on Methods, then Preferred. Empty groups are left out.
const DEALBREAK_LABEL = "Dealbreakers";
const groupLabel = (kind) => (kind === "dealbreak" ? DEALBREAK_LABEL : GROUP_LABELS[kind]);
function reportGroups(r) {
  const g = splitRules(r);
  return [
    ["dealbreak", g.must.filter((x) => x.knockout)],
    ["must", g.must.filter((x) => !x.knockout)],
    ["nice", g.nice],
  ].filter(([, rules]) => rules.length);
}

// A rule's name split into its gate ID ("C1") and title ("Vertical Fit"); rules without a code keep the whole name.
// A rule's name with its code demoted: "Access and Logging" then a quiet "C6" after it (HTML, escaped).
function quietName(ruleId) {
  const n = ruleName(ruleId);
  const m = /^([A-Z]{1,3}\d+) (.+)$/.exec(n);
  return m ? `${esc(m[2])} <span class="gate-code">${esc(m[1])}</span>` : esc(n);
}

function gateParts(x) {
  const name = ruleName(x.rule_id);
  return x.code && name.startsWith(`${x.code} `) ? { id: x.code, title: name.slice(x.code.length + 1) } : { id: "", title: name };
}

function groupBox(kind, title, rules, met, r, deciding, i, animate) {
  if (!rules.length) return "";
  // Card order, all in normal flow: Deciding Factor tag (if any), gate ID, title, then the result chip.
  const cards = rules.map((x) => {
    const p = gateParts(x);
    return `
      <li class="rule-card${x.rule_id === deciding ? " deciding" : ""}">
        ${x.rule_id === deciding ? decidingFlag : ""}
        <a class="rule-link" href="#report/${encodeURIComponent(r.run_id)}/${encodeURIComponent(x.rule_id)}" data-rule="${esc(x.rule_id)}"><span class="gate-name">${esc(p.title)}</span>${p.id ? `<span class="gate-id">${esc(p.id)}</span>` : ""}</a>
        ${statusChip(x)}
      </li>`;
  }).join("");
  return `
    <section class="group group-${kind}${animate ? " vt-reveal" : ""}" aria-labelledby="g-${kind}" style="--i:${i}">
      <div class="group-head"><h3 id="g-${kind}">${title}</h3><span class="group-count">${met} of ${rules.length} met</span></div>
      <ul class="group-cards">${cards}</ul>
      ${withFoot(kind, r)}
    </section>`;
}

function groupedRules(r, animate) {
  const g = ruleGroups(r);
  return `
  <section class="rules-section" id="sec-rules" aria-labelledby="h-rules">
    <h2 id="h-rules">Requirements</h2>
    <p class="sub">${r.verdict.required_score !== undefined
      ? `A vendor is on the shortlist with no gaps when every dealbreaker gate is met, no required gate is Not Met, and the required score is at least ${Math.round((r.verdict.passes_threshold || 0.75) * 100)}%. Incomplete counts as half.`
      : "A vendor is on the shortlist with no gaps only when it meets every required gate."}</p>
    <div class="groups${animate ? " animate-groups" : ""}">
      ${reportGroups(r).map(([kind, rules], i) => groupBox(kind, groupLabel(kind), rules, rules.filter((x) => x.met).length, r, g.deciding, 2 + i, animate)).join("")}
    </div>
    <p class="next"><a class="text-link" href="#sec-evidence" data-jump="sec-evidence">See the Evidence ↓</a></p>
  </section>`;
}

// ---------- PDF (Full Report and Improvement Plan) ----------

// PDF order: by gate ID (C1, C2 … then F1 …, H1 …), so the tiles read the same way in both groups.
// Runs without codes (baseline v0.1) keep the report's order.
const idKey = (x) => { const m = /^([A-Z]+)(\d+)$/.exec(x.code || ""); return m ? [m[1], Number(m[2])] : ["~", 0]; };
const byId = (items) => [...items].sort((a, b) => {
  const [p, n] = idKey(a), [q, m] = idKey(b);
  return p < q ? -1 : p > q ? 1 : n - m;
});
// Severity for the detail cards: Not Met first, then Incomplete, then the rest.
const SEVERITY = { "not-met": 0, partial: 1, none: 2, met: 3 };

// What each ID prefix means, from the rule's pack in the rulebook (config/rulebooks/regulated_v0.4.yaml).
const PACK_MEANING = {
  core: "core rules, checked for every vendor",
  fintech: "fintech rules, for vendors that sell to financial services firms",
  healthcare: "healthcare rules, for vendors that sell to healthcare organizations",
  intake: "rules written from the vendor's intake call",
};
function idLegend(r) {
  const seen = new Map();
  for (const x of byId(r.rules)) {
    const m = /^([A-Z]+)\d+$/.exec(x.code || "");
    if (m && !seen.has(m[1])) seen.set(m[1], x.pack);
  }
  if (!seen.size) return "";
  return `<p class="pd-legend">${[...seen].map(([prefix, pack]) =>
    `<strong>${esc(prefix)}</strong> ${esc(PACK_MEANING[pack] || "[placeholder: meaning not found in the rulebook]")}`).join(" · ")}</p>`;
}

// The PDF's rule summary: Required and Preferred groups, tiles in ID order, each linking to its detail card.
function pdfRuleGroups(r, linked = new Set()) {
  const deciding = decidingRule(r);
  const cards = (rules) => byId(rules).map((x) => {
    const isDeciding = deciding && deciding.rule_id === x.rule_id;
    const p = gateParts(x);
    const long = Math.max(...p.title.split(/\s+/).map((w) => w.length)) > 12;  // one long word steps the font down
    const name = `<span class="gate-name">${esc(p.title)}</span>${p.id ? ` <span class="gate-id">${esc(p.id)}</span>` : ""}`;
    return `
      <article class="rule-card${isDeciding ? " deciding" : ""}${long ? " pd-long" : ""}">
        ${isDeciding ? decidingFlag : ""}
        <h4>${linked.has(x.rule_id) ? `<a class="pd-tile-link" href="#pd-${esc(x.rule_id)}">${name}</a>` : name}</h4>
        ${statusChip(x)}
      </article>`;
  }).join("");
  // Dealbreakers (knockout gates) get their own group above the other Required gates, as on Methods.
  const groups = reportGroups(r).map(([kind, rules]) => [kind, groupLabel(kind), rules]);
  const shell = (kind, label, rules) => `
      <section class="group group-${kind}" aria-labelledby="pd-g-${kind}">
        <div class="group-head"><h3 id="pd-g-${kind}">${esc(label)}</h3><span class="group-count">${rules.filter((x) => x.met).length} of ${rules.length} met</span></div>
        <div class="pd-cards">${cards(rules)}</div>
      </section>`;
  return `
    <div class="pd-rules">${groups.map(([kind, label, rules]) => shell(kind, label, rules)).join("")}
    </div>
    ${idLegend(r)}`;
}

// ---------- Improvement steps: Add to plan, or Skip with a reason ----------

// The step's state lives in its action area: two buttons while undecided, then a quiet line with Undo.
const inPlan = () => `<span class="decided-note in-plan">${icon("check")}In Plan</span>
          <button type="button" data-act="unplan" class="quiet">Undo</button>`;

function decisionButtons(entry) {
  const d = stepDecision(entry);
  if (d.status === "In plan") return inPlan();
  if (d.status === "Skipped") return `<span class="decided-note">Skipped · ${esc(SKIP_REASONS[d.skip_reason])}</span>
          <button type="button" data-act="restore" class="quiet">Restore</button>`;
  return `<button type="button" data-act="plan" class="outline">Add to Plan</button>
          <button type="button" data-act="skip" class="quiet" aria-expanded="false">Skip</button>`;
}

// Pick a reason, add an optional note, then confirm. A skip without a reason is never recorded.
function skipRow(s) {
  return `
          <div class="skip-row" hidden role="group" aria-label="Skip this step">
            <span class="skip-label">Skip Because:</span>
            ${Object.entries(SKIP_REASONS).map(([key, label]) =>
              `<button type="button" class="reason" data-act="pick-reason" data-reason="${key}" aria-pressed="false"><span class="pressed-ico">${icon("check")}</span>${esc(label)}</button>`).join("")}
            <label class="note">Note (Optional)<input type="text" value="${esc(s.note || "")}"></label>
            <div class="skip-confirm">
              <button type="button" class="primary" data-act="confirm-skip" aria-disabled="true">Skip Step</button>
              <button type="button" class="link-btn" data-act="cancel-skip">Cancel</button>
            </div>
          </div>`;
}

function stepItem(step, n, s) {
  const text = s.edited_text || step.text;
  return `
      <li class="step" data-step="${esc(step.id)}">
        <div class="step-body">
          <p class="fix-text">${esc(text)}</p>
          ${s.edited_text ? `<p class="muted small">Edited by reviewer. Original: ${esc(step.text)}</p>` : ""}
          ${s.note && stepDecision(s).status !== "To review" ? `<p class="muted small step-note">Note: ${esc(s.note)}</p>` : ""}
        </div>
        <div class="actions">
          ${decisionButtons(s)}
        </div>
        ${stepDecision(s).status === "To review" ? skipRow(s) : ""}
      </li>`;
}

function planButton(r, mine, where) {
  const can = canGeneratePlan(r, mine);
  const id = `plan-why-${where}`;
  const generated = mine._meta?.plan_generated_at;
  return `
    <div class="plan-gen">
      <button type="button" class="primary gen-plan" aria-disabled="${can.ok ? "false" : "true"}" aria-describedby="${id}">Generate Plan PDF</button>
      <span class="small ${can.ok ? "muted" : "plan-alert"}" id="${id}">${can.ok ? "In the print dialog, choose Save as PDF." : esc(can.reason)}</span>
      ${generated ? `<span class="muted small block plan-last">Last plan generated ${esc(when(generated))}.</span>` : ""}
    </div>`;
}

// A gate's short descriptor from its rulebook's Methods copy ("Where customer data is stored, exported and deleted.").
function gateNote(r, ruleId) {
  const rules = (INDEX.rulebooks || {})[r.rulebook?.path] || [];
  return rules.find((x) => x.id === ruleId)?.methods?.note || "";
}

function whatToFix(r) {
  const mine = loadReviews()[r.run_id] || {};
  // A result chip that opens the rule's card in the Evidence section below.
  const evidenceChip = (x) => `<a class="chip-link" href="#report/${encodeURIComponent(r.run_id)}/${encodeURIComponent(x.rule_id)}" data-rule="${esc(x.rule_id)}"><span class="sr-only">See the evidence for ${esc(ruleName(x.rule_id))}: </span>${statusChip(x)}</a>`;
  const progress = reviewProgress(r, mine);
  const fixFor = (id) => r.improvements.find((g) => g.rule_id === id && g.steps.length);
  // Steps held because the evidence may be on a page the seller wasn't given (never shown as fixes).
  const heldNote = (id) => {
    const n = (r.improvements.find((g) => g.rule_id === id)?.held_steps || []).length;
    return n ? `<span class="muted small held-note">${n} more ${n === 1 ? "step is" : "steps are"} on hold until we check a page the AI seller wasn't given.</span>` : "";
  };
  // An unmet required gate gets its steps; every other gate gets one row with its result chip.
  const gateItem = (x) => {
    const g = fixFor(x.rule_id);
    if (!g) {
      // Only an agent error gets a note; a met gate shows just its chip.
      const note = x.verdict === null || x.verdict === undefined ? `<span class="muted small">No verdict: an agent error, so re-run this gate</span>` : "";
      const added = stepDecision(mine[gateKey(x.rule_id)]).status === "In plan";
      // One sentence under every name: the held-step note when there is one, otherwise what the gate checks.
      const line = heldNote(x.rule_id) || (gateNote(r, x.rule_id) ? `<span class="muted small held-note">${esc(gateNote(r, x.rule_id))}</span>` : "");
      return `
    <li class="gate-row" data-step="${esc(gateKey(x.rule_id))}">
      <span class="gate-row-name">${quietName(x.rule_id)}${line}</span>
      <span class="done-note">${evidenceChip(x)}${note}
        ${added ? inPlan() : `<button type="button" data-act="plan" class="outline">Add to Plan</button>`}</span>
    </li>`;
    }
    return `
    <li class="fix gate">
      <div class="fix-head">
        <h4 class="gate-title">${quietName(g.rule_id)}</h4>
        ${x.met ? "" : `<span class="tag tag-fail">Fix First</span>`}
        ${statusChip(x)}
      </div>
      ${heldNote(g.rule_id)}
      <ol class="steps">${g.steps.map((st, i) => stepItem(st, i + 1, mine[st.id] || {})).join("")}</ol>
      <details class="why"><summary>Why the AI Buyer Flagged It</summary><p><span class="label">AI Buyer's Note</span> ${esc(g.buyer_reason || "—")}</p></details>
    </li>`;
  };
  const g = splitRules(r);
  const anyFix = r.improvements.some((x) => x.steps.length);
  const groups = reportGroups(r)
    .map(([k, rules]) => groupShell(k, `fx-g-${k}`, rules, `<ul class="gate-items">${rules.map(gateItem).join("")}</ul>${withFoot(k, r)}`)).join("");
  return `
  <section class="card" id="sec-fix" aria-labelledby="h-fix">
    <h2 id="h-fix">Insights</h2>
    <p class="sub">For each required gate that isn't met: one step per missing part of the evidence standard, up to three. Steps are fixed text from the rulebook, so no model writes them. Select which items to include in a printable plan, ready to hand to your website manager, or generate the full report with the button on the left.</p>
    ${anyFix ? "" : `<p class="muted">Nothing to fix: every required gate was met.</p>`}
    <div class="group-stack">${groups}</div>
    ${planArea(r, mine)}
    <p class="muted small save-note" id="save-note">Decisions are saved in this browser only.</p>
  </section>`;
}

function density(r) {
  const d = r.density;
  const body = d.defined
    ? `<p class="big">${esc(d.value)}</p><p class="muted">${esc(d.definition)}</p>
       ${d.low_specificity_sentences.length ? `<ul class="plain">${d.low_specificity_sentences.map((s) => `<li><mark>${esc(s)}</mark></li>`).join("")}</ul>` : ""}`
    : "";
  if (!body) return "";  // not defined yet, so nothing to show
  return `<section class="card dashed" aria-labelledby="h-density"><h2 id="h-density">Information Density</h2>${body}</section>`;
}

function runDetails(r) {
  const d = r.run_details;
  const source = r.synthetic ? "Synthetic data, marked as such." : "Real public pages collected for this run.";
  const practice = r.role === "practice" ? " Practice vendor: never ranked." : "";
  return `
  <details class="card run-details">
    <summary><h2 id="h-details">Run Details</h2>${icon("caret")}</summary>
    <p class="muted">${source}${practice}</p>
    <dl class="details">
      <div><dt>Model Calls</dt><dd>${d.calls}</dd></div>
      <div><dt>Tokens</dt><dd>${d.input_tokens.toLocaleString()} in · ${d.output_tokens.toLocaleString()} out</dd></div>
      <div><dt>Time</dt><dd>${d.wall_seconds} s</dd></div>
      <div><dt>Estimated Cost</dt><dd>${d.list_cost_usd === null ? "—" : money(d.list_cost_usd)}</dd></div>
    </dl>
  </details>`;
}


const live = document.getElementById("live");
function announce(message) {
  live.textContent = "";
  setTimeout(() => { live.textContent = message; }, 50);  // a fresh change so screen readers repeat it
}

// Save one step's change, re-render, announce it, and put focus back on that step.
async function record(r, stepId, change, message) {
  const all = loadReviews();
  const mine = all[r.run_id] || (all[r.run_id] = {});
  const prev = mine[stepId] || {};
  // The note lives in the Skip row, so it is read only while that row is open.
  const noteInput = app.querySelector(`[data-step="${CSS.escape(stepId)}"] .skip-row:not([hidden]) .note input`);
  const entry = { ...prev, ...change, note: noteInput ? noteInput.value.trim() : (prev.note || ""), reviewed_at: new Date().toISOString() };
  if (entry.status !== "Skipped") entry.skip_reason = null;
  if (!entry.status) delete entry.status;
  mine[stepId] = entry;
  const ok = saveReviews(all);
  await render();
  const p = reviewProgress(r, mine);
  announce(`${message} ${p.decided} of ${p.total} ${p.total === 1 ? "step" : "steps"} decided.`);
  const saveNote = document.getElementById("save-note");
  if (saveNote) {
    saveNote.textContent = ok ? "Saved in this browser." : "This browser won't save decisions, so they'll be lost when you leave the page.";
  }
  const again = app.querySelector(`[data-step="${CSS.escape(stepId)}"] button[data-act]`);
  (again || app).focus({ preventScroll: true });
}

function wireSteps(r) {
  app.querySelectorAll("[data-step]").forEach((card) => {
    const id = card.dataset.step;
    const row = card.querySelector(".skip-row");
    const skipBtn = card.querySelector('button[data-act="skip"]');
    const planBtn = card.querySelector('button[data-act="plan"]');
    const confirm = card.querySelector('button[data-act="confirm-skip"]');
    card.querySelectorAll("button[data-act]").forEach((btn) => btn.addEventListener("click", () => {
      const act = btn.dataset.act;
      if (act === "plan") return record(r, id, { status: "In plan" }, "Added to plan.");
      if (act === "unplan") return record(r, id, { status: null }, "Removed from plan.");
      if (act === "restore") return record(r, id, { status: null }, "Restored to review.");
      if (act === "pick-reason") {
        row.querySelectorAll(".reason").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        row.dataset.reason = btn.dataset.reason;
        confirm.setAttribute("aria-disabled", "false");
        return;
      }
      if (act === "confirm-skip") {
        const reason = row.dataset.reason;
        if (!reason) return;
        return record(r, id, { status: "Skipped", skip_reason: reason }, `Skipped: ${SKIP_REASONS[reason]}.`);
      }
      if (act === "skip" || act === "cancel-skip") {
        const open = act === "skip" && row.hidden;  // Skip toggles the row
        row.hidden = !open;
        skipBtn.setAttribute("aria-expanded", String(open));
        // While the reasons are open, Add to Plan steps back.
        planBtn.classList.toggle("outline", !open);
        (open ? row.querySelector(".reason") : skipBtn).focus();
        return;
      }
    }));
  });
  app.querySelectorAll(".gen-plan").forEach((btn) => btn.addEventListener("click", () => {
    if (btn.getAttribute("aria-disabled") === "true") return;
    generatePlan(r);
  }));
}

// review_log.json export. Not wired to any button since the export button was removed; kept for a later decision.
function exportLog(r, mine) {
  const model = planModel(r, mine);
  const log = {
    run_id: r.run_id,
    vendor: r.vendor,
    exported_at: new Date().toISOString(),
    plan_generated_at: mine._meta?.plan_generated_at || null,
    plan_order: model.order,
    decisions: r.improvements.flatMap((g) => g.steps.map((st, i) => {
      const e = mine[st.id] || {};
      const d = stepDecision(e);
      return {
        step_id: st.id,
        rule_id: g.rule_id,
        must_have: g.must_have,
        step_number: i + 1,
        part: st.part,
        original_step: st.text,
        final_step: e.edited_text || st.text,
        status: d.status,
        skip_reason: d.skip_reason,
        note: e.note || "",
        reviewed_at: e.reviewed_at || null,
      };
    })),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(log, null, 2)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "review_log.json" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Left pane collapse (desktop only): a per-viewer preference, so browser storage is fine; it fails safe to open.
const PANE_KEY = "vettro:side-pane:collapsed";
function paneCollapsed() {
  try { return localStorage.getItem(PANE_KEY) === "1"; } catch { return false; }
}
function paneToggle() {
  const collapsed = paneCollapsed();
  return `<button type="button" class="pane-toggle" aria-expanded="${!collapsed}" aria-label="${collapsed ? "Show Panel" : "Hide Panel"}">${icon(collapsed ? "chevronRight" : "chevronLeft")}<span class="pane-toggle-text">Hide</span></button>`;
}
function wirePaneToggle() {
  const btn = app.querySelector(".pane-toggle");
  btn.addEventListener("click", () => {
    const collapse = btn.getAttribute("aria-expanded") === "true";
    try { collapse ? localStorage.setItem(PANE_KEY, "1") : localStorage.removeItem(PANE_KEY); } catch { /* this visit only */ }
    app.querySelector(".overview").classList.toggle("pane-collapsed", collapse);
    btn.setAttribute("aria-expanded", String(!collapse));
    btn.setAttribute("aria-label", collapse ? "Show Panel" : "Hide Panel");
    btn.innerHTML = `${icon(collapse ? "chevronRight" : "chevronLeft")}<span class="pane-toggle-text">Hide</span>`;
  });
}

function renderReport(r) {
  const animate = animateNow;
  app.classList.toggle("animate", animate);
  app.innerHTML = `
    <div class="overview${paneCollapsed() ? " pane-collapsed" : ""}">
      <aside class="side-pane">
        <div class="pane-top">
          ${paneToggle()}
          ${sectionIndex()}
        </div>
        <div class="report-actions">
          <button type="button" class="primary" id="full-report">Generate Full Report</button>
          <a class="button button-secondary" href="#sec-fix" data-jump="sec-fix">Customize Report</a>
        </div>
      </aside>
      <div class="report-top">
        <h1>Vettro Verdict</h1>
        ${contextBlock(r, animate)}
      </div>
      <div class="panels" id="sec-verdict">${verdictPanel(r, animate)}${rankPanel(r, animate)}</div>
      ${groupedRules(r, animate)}
      ${whatToFix(r)}
      ${competitionSection()}
      ${evidenceSection(r)}
      <section class="details-section" id="sec-details" aria-label="Run Details">${density(r)}${runDetails(r)}</section>
    </div>`;
  animateNow = false;
  wireSectionIndex();
  const why = app.querySelector(".see-why");
  why.addEventListener("click", () => {
    const open = why.getAttribute("aria-expanded") !== "true";
    why.setAttribute("aria-expanded", String(open));
    document.getElementById("why-text").hidden = !open;
  });
  document.getElementById("full-report").addEventListener("click", () => generatePlan(r, { full: true }));
  wirePaneToggle();
  // Rule names (Requirements) and result chips (Insights) open that rule's evidence below without leaving the page.
  app.querySelectorAll("a[data-rule]").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    openEvidenceRule(a.dataset.rule);
  }));
  wireSteps(r);
  wireScrollCues();
  placeGroupFrames();
  document.fonts.ready.then(placeGroupFrames);
}

// Competition group frames: one rounded outline per group, from the top of its pill to below the last row.
// Measured from the table, so they scroll with their columns and slide under the pinned Rank and Vendor.
function placeGroupFrames() {
  app.querySelectorAll(".compare-wrap").forEach((wrap) => {
    const base = wrap.getBoundingClientRect();
    const bottom = wrap.querySelector("tr.frame-pad").getBoundingClientRect().bottom;
    wrap.querySelectorAll(".col-frame").forEach((frame) => {
      const pill = wrap.querySelector(`[data-frame="${frame.dataset.frameFor}"]`);
      if (!pill) { frame.hidden = true; return; }
      const r = pill.getBoundingClientRect();
      Object.assign(frame.style, { left: `${r.left - base.left}px`, top: `${r.top - base.top}px`, width: `${r.width}px`, height: `${bottom - r.top}px` });
    });
  });
  clipGroupFrames();
}

// While the table scrolls, cut each frame off where the pinned columns end, so no outline shows through them.
function clipGroupFrames() {
  app.querySelectorAll(".compare-wrap").forEach((wrap) => {
    const pinned = wrap.querySelector("thead tr:last-child .pin-2");
    if (!pinned) return;
    const edge = pinned.getBoundingClientRect().right;
    wrap.querySelectorAll(".col-frame").forEach((frame) => {
      const cut = Math.max(0, edge - frame.getBoundingClientRect().left);
      frame.style.clipPath = cut ? `inset(-4px -4px -4px ${cut}px)` : "";
    });
  });
}

// Wide tables scroll inside their card: an edge fade shows there is more to the right, and a line
// marks the pinned Rank and Vendor columns once the table has scrolled.
function wireScrollCues() {
  app.querySelectorAll(".scroll-frame").forEach((frame) => {
    const box = frame.querySelector(".scroll");
    const update = () => {
      frame.classList.toggle("more-right", box.scrollLeft + box.clientWidth < box.scrollWidth - 1);
      frame.classList.toggle("scrolled", box.scrollLeft > 0);
      clipGroupFrames();
    };
    box.addEventListener("scroll", update, { passive: true });
    new ResizeObserver(() => { update(); placeGroupFrames(); }).observe(box.querySelector("table") || box);
    update();
  });
}

// ---------- Plan area (inside Insights): steps in the plan, skipped steps, the plan PDF ----------

function planArea(r, mine) {
  const model = planModel(r, mine);
  const p = reviewProgress(r, mine);
  const row = (id) => r.rules.find((x) => x.rule_id === id);
  const n = model.order.length + model.inPlan.filter((g) => g.kind === "line").length;
  const inPlan = model.inPlan.map((g) => g.kind === "line" ? `
    <li class="plan-gate plan-line" data-step="${esc(gateKey(g.rule_id))}">
      <div class="fix-head"><h4>${quietName(g.rule_id)}</h4>${statusChip(row(g.rule_id))}</div>
      <div class="actions"><button type="button" data-act="unplan">Remove</button></div>
    </li>` : `
    <li class="plan-gate">
      <div class="fix-head"><h4>${quietName(g.rule_id)}</h4>${statusChip(row(g.rule_id))}</div>
      <ol class="plan-steps">${g.steps.map((s) => `
        <li data-step="${esc(s.step_id)}">
          <p class="fix-text">${esc(s.text)}${s.edited ? ` <span class="tag">Edited</span>` : ""}</p>
          ${s.note ? `<p class="muted small">Note: ${esc(s.note)}</p>` : ""}
          <div class="actions"><button type="button" data-act="unplan">Remove</button></div>
        </li>`).join("")}</ol>
    </li>`).join("");
  const skipped = model.skipped.map((s) => `
    <li data-step="${esc(s.step_id)}">
      <div class="skip-item">
        <div>
          <span class="muted small">${quietName(s.rule_id)}</span>
          <p class="fix-text">${esc(s.text)}</p>
          ${chip("skipped", "skip", s.reason_label)}
          ${s.note ? `<p class="muted small">Note: ${esc(s.note)}</p>` : ""}
        </div>
        <button type="button" data-act="restore">Restore</button>
      </div>
    </li>`).join("");
  return `
    <section class="plan-area" aria-labelledby="h-plan">
      <div class="plan-area-head">
        <h3 id="h-plan">Your Plan</h3>
        <span class="badge" aria-label="${n} ${n === 1 ? "item" : "items"} added to the plan">${n}</span>
        ${p.total ? `<span class="muted small">${p.decided} of ${p.total} ${p.total === 1 ? "step" : "steps"} decided</span>` : ""}
      </div>
      ${inPlan ? `<ul class="plain plan-list">${inPlan}</ul>` : `<p class="muted">Nothing added yet. Add steps or gates from the cards above.</p>`}
      ${skipped ? `<h4 class="skipped-head">Skipped</h4><ul class="plain skip-list">${skipped}</ul>` : ""}
      ${planButton(r, mine, "fix")}
    </section>`;
}

// ---------- Plan PDF: assembled by code, printed by the browser ----------

const isoDate = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const pdfWhen = (iso) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
const pdfDate = (iso) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });
// The Methods page, linked at the end of the PDFs (the site's own address, so it works on any deploy).
const METHODS_URL = `${location.origin}${location.pathname.replace(/[^/]*$/, "")}#methods`;

function planDocument(r, mine, generated, opts = {}) {
  const { heading = `Improvement Plan: ${r.vendor}`, intro = "", showSkipped = true, detailsHeading = "In the Plan" } = opts;
  const model = planModel(r, mine);
  const row = (id) => r.rules.find((x) => x.rule_id === id) || { rule_id: id };
  // Detail cards: Not Met first, then Incomplete, each group in ID order (the tiles stay in ID order).
  const inPlan = byId(model.inPlan.map((g) => ({ ...g, code: row(g.rule_id).code })))
    .sort((a, b) => SEVERITY[ruleStatus(row(a.rule_id)).key] - SEVERITY[ruleStatus(row(b.rule_id)).key]);
  const card = (g) => {
    const note = g.buyer_reason || row(g.rule_id).buyer_reason;
    const steps = g.steps || [];
    const stepNote = (s) => (s.note ? `<p class="pd-note">Reviewer's note: ${esc(s.note)}</p>` : "");
    const ask = !steps.length ? "" : `
      <p class="pd-label">Ask the Vendor</p>
      ${steps.length === 1 ? `<p class="pd-step">${esc(steps[0].text)}</p>${stepNote(steps[0])}`
        : `<ol class="pd-steps">${steps.map((s) => `<li><p>${esc(s.text)}</p>${stepNote(s)}</li>`).join("")}</ol>`}`;
    return `
    <section class="pd-gate pd-atom" id="pd-${esc(g.rule_id)}">
      <div class="pd-gate-head"><h3>${quietName(g.rule_id)}</h3>${statusChip(row(g.rule_id))}</div>
      ${note ? `<p class="pd-label">AI Buyer's Note</p><p class="pd-reason">${esc(note)}</p>` : `<p class="pd-reason">No note for this rule.</p>`}
      ${ask}
    </section>`;
  };
  const skipped = model.skipped.map((s) => `
    <li class="pd-atom"><p><strong>${quietName(s.rule_id)}:</strong> ${esc(s.text)}</p>
      <p class="pd-note">Reason: ${esc(s.reason_label)}${s.note ? `. Reviewer's note: ${esc(s.note)}` : ""}</p></li>`).join("");
  return `
    <article class="pd" data-foot="${esc(`${r.vendor} · Run ${pdfDate(r.timestamp)}`)}">
      <header class="pd-head pd-atom">
        <h1 class="pd-title"><img class="pd-logo" src="brand/logo-light.svg" alt="Vettro" width="453" height="100"><span>${esc(heading)}</span></h1>
        <p class="pd-meta">Run ${esc(pdfWhen(r.timestamp))}</p>
      </header>
      <div class="pd-first pd-atom">
        <h2 class="pd-section">Verdict</h2>
        <div class="pd-verdict">${verdictText(r.verdict.decision)}</div>
        <h2 class="pd-section">Summary</h2>
        ${pdfRuleGroups(r, new Set(inPlan.map((g) => g.rule_id)))}
      </div>
      <section class="pd-details">
        <h2 class="pd-section pd-details-head pd-atom pd-keep pd-newpage">${esc(detailsHeading)}</h2>
        ${intro ? `<p class="pd-intro pd-atom">${intro}</p>` : ""}
        ${inPlan.map(card).join("") || `<p class="pd-atom">Nothing was added.</p>`}
      </section>
      ${showSkipped ? `<h2 class="pd-section pd-atom pd-keep">Skipped</h2>
      ${skipped ? `<ul class="pd-skipped">${skipped}</ul>` : `<p class="pd-atom">No steps were skipped.</p>`}` : ""}
      <div class="pd-end pd-atom">
        <p class="pd-more">More on how Vettro's rules, testing and reporting work is on our Methods page: <a href="${esc(METHODS_URL)}">${esc(METHODS_URL.replace(/^https?:\/\//, ""))}</a></p>
        <footer class="pd-foot">
          <p>AI buyer's notes are written by AI from the vendor's public pages, not by a person.</p>
          <p>Generated ${esc(generated.toLocaleDateString([], { dateStyle: "long" }))}.</p>
          <div class="pd-sign">
            <img src="brand/logo-light.svg" alt="Vettro" width="453" height="100">
            <span>Can your buyer's AI confirm what your site claims?</span>
          </div>
        </footer>
      </div>
    </article>`;
}

// Page layout for both PDFs, done here instead of by the browser, so Chrome and Safari print the same pages:
// Safari ignores CSS page footers and cut off the end of long reports when it paginated on its own.
// #print-root is shown at the page's content width (Letter, 0.75 in margins: 7 x 9.5 in), each block marked
// .pd-atom is measured, and every page gets its blocks, a forced break, and a footer at its bottom
// ("{Vendor} · Run {date}" and "Page X of Y"). The closing block (.pd-end) sits at the bottom of the last page.
// Blocks never split; a heading marked .pd-keep never ends a page; .pd-newpage starts one.
const PD_PAGE_H = 9.5 * 96;    // content height of a Letter page with 0.75 in margins, in CSS px
const PD_FOOT_H = 14 * 4 / 3;  // .pd-pagefoot: 14pt
const PD_SAFETY = 16;          // room for rounding between this measurement and the printed layout

function layoutPlanPages(article) {
  const atoms = [...article.querySelectorAll(".pd-atom")];
  const box = (el) => el.getBoundingClientRect();
  const marginTop = (el) => parseFloat(getComputedStyle(el).marginTop) || 0;
  const usable = PD_PAGE_H - PD_FOOT_H - PD_SAFETY;
  const pages = [];  // [{ atoms: [el], used: px }]
  let page = null;
  atoms.forEach((el, i) => {
    const r = box(el);
    const gap = i ? r.top - box(atoms[i - 1]).bottom : 0;
    // A heading that keeps with the next block needs room for both.
    const next = atoms[i + 1];
    const need = el.classList.contains("pd-keep") && next ? box(next).bottom - r.top : r.height;
    const fresh = !page || el.classList.contains("pd-newpage") || page.used + gap + need > usable;
    if (fresh) {
      page = { atoms: [], used: marginTop(el) };
      pages.push(page);
      if (pages.length > 1) el.classList.add("pd-break");
    } else {
      page.used += gap;
    }
    page.atoms.push(el);
    page.used += r.height;
  });
  // The closing block goes to the bottom of the last page.
  const last = pages[pages.length - 1];
  const end = article.querySelector(".pd-end");
  if (end && last.atoms.includes(end)) {
    // Padding, not margin: it never collapses or gets dropped at the top of a page.
    const room = usable - last.used;
    end.style.paddingTop = `${(parseFloat(getComputedStyle(end).paddingTop) || 0) + room}px`;
    last.used += room;
  }
  // A footer at the bottom of every page, after its last block.
  const label = article.dataset.foot || "";
  pages.forEach((p, i) => {
    const foot = document.createElement("div");
    foot.className = "pd-pagefoot";
    foot.innerHTML = `<span>${esc(label)}</span><span>Page ${i + 1} of ${pages.length}</span>`;
    const lastAtom = p.atoms[p.atoms.length - 1];
    lastAtom.after(foot);
    foot.style.marginTop = `${Math.max(0, PD_PAGE_H - PD_FOOT_H - PD_SAFETY / 2 - p.used)}px`;
  });
}

// Full report: every step and every gate counted as "Add to Plan" for this document only; saved decisions are not touched.
function allStepsInPlan(r, mine) {
  const out = {};
  for (const g of r.improvements) for (const st of g.steps) out[st.id] = { ...(mine[st.id] || {}), status: "In plan", skip_reason: null };
  for (const x of r.rules) out[gateKey(x.rule_id)] = { status: "In plan" };  // gates without steps: one line each
  return out;
}

async function generatePlan(r, { full = false } = {}) {
  const all = loadReviews();
  const mine = all[r.run_id] || (all[r.run_id] = {});
  const generated = new Date();
  if (!full) {
    mine._meta = { ...(mine._meta || {}), plan_generated_at: generated.toISOString() };
    saveReviews(all);
  }
  const root = document.getElementById("print-root");
  root.innerHTML = full
    ? planDocument(r, allStepsInPlan(r, mine), generated, {
        heading: `Verdict Report: ${r.vendor}`, detailsHeading: "Details", showSkipped: false,
        intro: "Every rule is listed, with every recommended step." })
    : planDocument(r, mine, generated);
  document.body.classList.add("printing-plan");  // shows #print-root at page width, so its blocks can be measured
  await Promise.all([document.fonts.ready, ...[...root.querySelectorAll("img")].map((img) => img.decode().catch(() => {}))]);
  layoutPlanPages(root.querySelector(".pd"));
  const title = document.title;
  // The browser uses the page title for the PDF's file name and its title field.
  document.title = full ? `Vettro Verdict Report, ${r.vendor}, ${isoDate(r.timestamp)}` : `Vettro Improvement Plan, ${r.vendor}, ${isoDate(r.timestamp)}`;
  window.addEventListener("afterprint", () => {
    document.title = title;
    document.body.classList.remove("printing-plan");
    root.innerHTML = "";
    render();
  }, { once: true });
  window.print();
}

// ---------- Evidence ----------

// Why the seller had nothing to quote (src/status.py). Runs built before statuses existed say "not found".
function noEvidenceText(rule) {
  if (rule.status === "not_retrieved") return "Needs page check: a collected page the seller wasn't given may hold this. Check the page before release.";
  if (rule.status === "not_collected") return "Not collected: a page this rule needs wasn't saved for this run.";
  return "Not found in reviewed sources.";
}

function quoteItems(rule) {
  if (!rule.quotes.length) {
    return `<p class="muted">${rule.published === false ? noEvidenceText(rule) : "No quotes were given."}</p>`;
  }
  return `<ul class="quote-list">${rule.quotes.map((q) => `
    <li class="${q.verified ? "ok" : "bad"}">
      <span class="q-icon" role="img" aria-label="${q.verified ? "Verified on the cited page" : "Not verified"}">${icon(q.verified ? "check" : "x")}</span>
      <span class="q-text mono">“${esc(q.text)}”${q.verified ? "" : `<span class="q-why">Not verified: ${esc(q.reason)}</span>`}</span>
      <span class="q-source">${esc(pageName(q.source))}</span>
    </li>`).join("")}</ul>`;
}

// Evidence: every quote per rule, checked against its cited page; on the Vettro Verdict page under Insights.
function evidenceSection(r) {
  const q = quoteCounts(r.rules);
  const deciding = decidingRule(r);
  const card = (x) => {
    const s = ruleStatus(x);
    const isDeciding = deciding && deciding.rule_id === x.rule_id;
    return `
    <details class="card evidence-card${isDeciding ? " deciding" : ""}">
      <summary class="ev-head">
        <span class="status-dot dot-${s.key}" aria-hidden="true">${icon(STATUS_ICON[s.key])}</span>
        <h4 id="ev-${esc(x.rule_id)}">${quietName(x.rule_id)}</h4>
        <span class="muted small">${x.quotes.length} ${x.quotes.length === 1 ? "quote" : "quotes"}</span>
        ${isDeciding ? decidingFlag : ""}
        <span class="push">${statusChip(x)}</span>
        <span class="chev" aria-hidden="true"></span>
      </summary>
      <div class="ev-body">
        ${quoteItems(x)}
        ${x.buyer_reason ? `<p class="buyer-note${isDeciding ? " pull" : ""}"><span class="label">AI Buyer's Note</span> ${esc(x.buyer_reason)}</p>` : ""}
      </div>
    </details>`;
  };
  const g = splitRules(r);
  const cards = reportGroups(r)
    .map(([k, rules]) => groupShell(k, `ev-g-${k}`, rules, `<div class="ev-cards">${rules.map(card).join("")}</div>${withFoot(k, r)}`)).join("");
  const allOk = q.total > 0 && q.verified === q.total;
  return `
  <section class="evidence-section" id="sec-evidence" aria-labelledby="h-evidence">
    <div class="page-head">
      <h2 id="h-evidence">Evidence</h2>
      <p class="sub">Every quote below was checked against the page it cites.</p>
      ${chip(allOk ? "met" : "partial", allOk ? "check" : "half", `${q.verified} of ${q.total} Quotes Verified`)}
    </div>
    <div class="group-stack">${cards}</div>
  </section>`;
}

// ---------- Run history ----------

// One row per run: vendor and time, the verdict words, Rules Met, and See Report. The full counts live on the report.
function historyRow(run) {
  const c = runCounts(run);
  return `
    <li class="h-row">
      <div class="h-main">
        <div class="h-title"><strong>${esc(run.vendor)}</strong></div>
        <div class="muted small">${esc(when(run.timestamp))}</div>
      </div>
      <span class="h-verdict">${verdictText(run.decision)}</span>
      <dl class="h-stats">
        <div><dt>Rules Met</dt><dd>${c.met}/${c.total}</dd></div>
      </dl>
      <a class="button" href="#report/${encodeURIComponent(run.run_id)}" aria-label="See report for ${esc(run.vendor)}, ${esc(when(run.timestamp))}">See Report</a>
    </li>`;
}

const runCount = (n) => `${n} ${n === 1 ? "Run" : "Runs"}`;

// Current runs first; runs marked "archived" (config/archived_runs.yaml) sit in a closed Archive below.
// The Archive opens by itself when the report being viewed is one of its runs.
function renderHistory() {
  const current = INDEX.runs.filter((run) => !run.archived);
  const archived = INDEX.runs.filter((run) => run.archived);
  const viewingArchived = archived.some((run) => run.run_id === currentRunId);
  const archive = archived.length ? `
      <details class="card run-details history-archive"${viewingArchived ? " open" : ""}>
        <summary><h2 id="h-archive">Archive</h2><span class="archive-meta"><span class="chip chip-neutral">${runCount(archived.length)}</span>${icon("caret")}</span></summary>
        <p class="muted">Earlier test runs, kept for reference.</p>
        <ul class="history">${archived.map(historyRow).join("")}</ul>
      </details>` : "";
  app.innerHTML = `
    <div class="stack">
      <header class="page-head">
        <h1>Run History</h1>
      </header>
      <section class="card">
        ${current.length ? `<ul class="history">${current.map(historyRow).join("")}</ul>` : `<p class="muted">No runs yet.</p>`}
      </section>${archive}
    </div>`;
}

// ---------- Competition (on Vettro Verdict, under Insights): one row per vendor, sorted by rank ----------

function competitionSection() {
  const scope = scopedIndex(currentRunId);
  const rows = standings(scope);
  const ranked = rows.some((x) => x.rank !== null);
  const byScore = rankVendors(scope).byScore;
  const mine = INDEX.runs.find((x) => x.run_id === currentRunId)?.vendor_folder;  // the vendor this report is about
  const rules = byGateOrder(scope.rules, (rule) => rule.id);
  const practice = scope.vendors.filter((v) => v.role === "practice").map((v) => v.name);
  const head = rules.map((rule) => `<th scope="col" class="gate-col">${quietName(rule.id)}</th>`).join("");
  // Group row: one Required and one Preferred container over their gate columns.
  const span = (kind) => {
    const n = rules.filter((rule) => (kind === "must") === Boolean(rule.must_have)).length;
    return n ? `<th scope="colgroup" colspan="${n}" class="col-group"><span class="col-group-box group-${kind}" data-frame="${kind}">${GROUP_LABELS[kind]}</span></th>` : "";
  };
  const body = rows.map((v) => {
    const isMine = v.folder === mine;
    const rank = v.rank === null ? "—" : `${v.tied ? "Tied " : ""}${ordinal(v.rank)}`;
    const cells = rules.map((rule) => {
      const cell = v.run?.rules[rule.id];
      return cell ? `<td class="gate-col">${statusChip(cell)}</td>` : `<td class="gate-col muted">—</td>`;
    }).join("");
    const result = v.run ? verdictResult(v.run, v.run.decision) : `<span class="muted">Not run yet</span>`;
    return `
    <tr${isMine ? ' class="is-mine"' : ""}>
      <td class="rank-cell pin pin-1">${rank}</td>
      <th scope="row" class="pin pin-2">${esc(v.name)}${v.role === "practice" ? ` <span class="tag">Practice</span>` : ""}${isMine ? ` <span class="tag tag-accent">This Report</span>` : ""}</th>
      ${cells}
      <td>${result}</td>
    </tr>`;
  }).join("");
  return `
  <section class="competition-section" id="sec-competition" aria-labelledby="h-competition">
    <div class="page-head">
      <h2 id="h-competition">Competition</h2>
      <p class="sub">Each vendor's latest run against the same buyer rulebook, ranked by ${byScore ? "verdict, dealbreakers met, then required score" : "verdict, then required gates met, then rules met"}; ties share a rank.${ranked ? "" : " Ranks appear once at least 2 vendors have complete runs."}${practice.length ? ` ${esc(practice.join(", "))} ${practice.length === 1 ? "is a practice vendor" : "are practice vendors"} and never ranked.` : ""}</p>
    </div>
    <div class="card"><div class="scroll-frame"><div class="scroll"><div class="compare-wrap"><table class="compare">
      <thead>
        <tr class="group-row"><td class="pin pin-1"></td><td class="pin pin-2"></td>${span("must")}${span("nice")}<td></td></tr>
        <tr><th scope="col" class="pin pin-1">Rank</th><th scope="col" class="pin pin-2">Vendor</th>${head}<th scope="col">Result</th></tr>
      </thead>
      <tbody>${body}<tr class="frame-pad" aria-hidden="true"><td colspan="${rules.length + 3}"></td></tr></tbody>
    </table>${["must", "nice"].map((k) => `<div class="col-frame col-frame-${k}" data-frame-for="${k}" aria-hidden="true"></div>`).join("")}</div></div></div></div>
  </section>`;
}

// ---------- Home ----------

const getStartedButton = (label, secondary = false) =>
  `<a class="button${secondary ? " button-secondary" : ""}" href="#get-started">${esc(label)}</a>`;
const leadList = (items) => `<ul class="lead-list">${items.map(([lead, text]) => `<li><strong>${esc(lead)}</strong> ${esc(text)}</li>`).join("")}</ul>`;

function planCard(name, price, unit, text, button, note = "") {
  return `
      <article class="card plan-card">
        <h3>${esc(name)}</h3>
        <p class="plan-price"><span class="plan-amount">${esc(price)}</span> <span class="muted">${esc(unit)}</span></p>
        <p class="plan-text">${esc(text)}</p>
        ${getStartedButton(button)}
        ${note ? `<p class="muted small plan-note">${esc(note)}</p>` : ""}
      </article>`;
}

const FAQ = [
  ["Is this what a real buyer's agent would decide?", "No. The report is a simulation based on the text of your public pages. It shows whether the proof an agent would look for is there, not what any specific buyer concluded."],
  ["What does it look at?", "Your public website only. A gate counts as met when the evidence is on a public page, in plain text."],
  ["Who writes the recommended fixes?", "They come from the rulebook as fixed text. A model does not write them, so the advice stays consistent from report to report."],
  ["What if we disagree with a finding?", "Every finding links to the quote behind it. You can skip any step and record a reason."],
  ["Can I share the results with my team?", "Yes. Build your plan from the steps you accept and export it as a PDF. Your plan decisions are saved in your browser only."],
  ["Which plan should I choose?", "Start with the audit to get a baseline. Add monitoring if you plan to fix the gaps and confirm they stay closed after your pages, certifications or the AI tools change."],
];

function renderHome() {
  const tiles = (items) => items.map(([lead, text]) => `<li class="card tile"><strong>${esc(lead)}</strong> ${esc(text)}</li>`).join("");
  app.innerHTML = `
    <div class="page home">
      <section class="hero" aria-labelledby="h-home">
        <h1 id="h-home">Can your buyer's AI confirm what your website claims?</h1>
        <p class="hero-sub">Buyers now use AI tools to research vendors, and the AI can only confirm what your public pages say, so your website has to make the case on its own. Vettro shows what it can confirm, the quote behind each answer, and what to publish where it can't.</p>
        <p class="hero-audience">For product marketing teams at mid-market SaaS companies that sell to banks, insurers, fintechs and health systems. We're starting with U.S. financial-data integration vendors.</p>
        <div class="hero-actions">
          <a class="button" href="#methods">Our Methods</a>
          <a class="button button-secondary" href="#sample">Sample Report</a>
        </div>
      </section>

      <section class="page-sec" aria-labelledby="h-gap">
        <h2 id="h-gap">The Long List Can Be Built Without You</h2>
        <p class="home-lead">Your pipeline reports show the deals you were considered for. They can't show the ones you never were. A buyer's AI tool reads your public pages, and if they don't answer the question, the analyst moves on and your team never finds out. We call the gap between what your product does and what your website proves <strong>friction</strong>.</p>
      </section>

      <section class="page-sec" aria-labelledby="h-tells">
        <h2 id="h-tells">What You'll Find in Your Vettro Verdict Report</h2>
        <ul class="tile-grid tile-grid-4">${tiles([
          ["A verdict and the rule behind it.", "Know whether a buyer's AI can shortlist you and what to fix first."],
          ["Fixes you can act on.", "Up to three steps for each Required rule that falls short."],
          ["Your rank against competitors.", "See how your public proof compares."],
          ["A plan you can hand off.", "Export your decisions as a PDF for your web, product and security teams."],
        ])}</ul>
      </section>

      <section class="page-sec" aria-labelledby="h-how">
        <h2 id="h-how">How It Works</h2>
        <ol class="how-steps">${[
          ["Two AIs work through each rule.", "A seller AI answers from up to nine saved passages of your public pages. A buyer AI from a different model family rates the answer."],
          ["Tools check every quote.", "Each one must match the page exactly. Every vendor is checked against the same rulebook. Which rules apply depends on what they sell."],
          ["You get the verdict, the proof and the fixes.", "Then build your plan and send it to the people who can change the pages."],
        ].map(([lead, text], i) => `<li class="card how-step"><span class="step-num" aria-hidden="true">${i + 1}</span><p><strong>${esc(lead)}</strong> ${esc(text)}</p></li>`).join("")}</ol>
      </section>

      <section class="page-sec" aria-labelledby="h-defend">
        <h2 id="h-defend">Findings You Can Defend in a Meeting</h2>
        <p class="sub">AI analysis is easy to doubt, so the report is built to be checked.</p>
        <ul class="tile-grid tile-grid-3">${tiles([
          ["Every quote is checked.", "Each is verified against its page, with a count such as 19 of 19."],
          ["Fixes are fixed text.", "A rulebook writes them, not a language model, so the same gap gets the same advice."],
          ["Limits are labeled.", "Model notes are labeled, and results are marked simulated and text only."],
        ])}</ul>
        <p class="muted small">A person will review every audit report before it's released.</p>
      </section>

      <section class="page-sec" aria-labelledby="h-plans">
        <h2 id="h-plans">Start With an Audit, Then Keep Checking</h2>
        <p class="sub">Get an audit to see where you stand today. Add monitoring to keep your proof current as your pages, certifications and the AI tools change.</p>
        <div class="plans">
          ${planCard("Tailored Friction Audit", PRICES.oneTime, "one time",
            "Best for seeing what your buyers' AI can confirm today. Includes an intake call, a full report with every verdict reviewed by a person, verified evidence, fixes and a plan PDF. Re-runs after fixes are not included.",
            `Book My Audit: ${PRICES.oneTime}`, "Pilot price, not yet validated.")}
          ${planCard("Monitoring", PRICES.monthly, "per month",
            `Best for fixing, re-running and tracking progress. Re-runs after a site redesign, a new certification or an AI model update, with each new gap flagged. Founding rate: ${PRICES.founding} a month for the first year, for our first 20 subscribers.`,
            "Join the Monitoring Waitlist", "Future enhancement, coming soon.")}
        </div>
        <p><a href="#faq">Read the FAQ</a></p>
      </section>

      <section class="hero closing" aria-labelledby="h-close">
        <h2 id="h-close">See What Your Buyer's AI Can't Confirm.</h2>
        <p class="hero-sub">Get your Vettro Verdict Report and close the first gap.</p>
        <div class="hero-actions">
          ${getStartedButton(`Book My Audit: ${PRICES.oneTime}`)}
          ${getStartedButton("Join the Monitoring Waitlist", true)}
        </div>
      </section>
    </div>`;
}

// ---------- Get Started: a front-end demo. Nothing is sent, checked or stored. ----------
// The sites entered on the form live in this variable only (never localStorage or cookies),
// so a reload or a direct visit starts fresh.

let demoSites = null;  // { product, slots: [4 raw inputs], comparisons: [filled ones] } from the last run, or null
const COMPARISON_SLOTS = 4;

// Get Started is a front-end demo, and both of its screens say so.
const demoNote = (text) => `<p class="demo-note">${icon("info")}<span>${esc(text)}</span></p>`;

const fieldTag = (required) => `<span class="field-tag${required ? " field-tag-required" : ""}">${required ? "Required" : "Optional"}</span>`;

function renderGetStarted(sub) {
  if (sub === "running") return renderRunning();
  const saved = demoSites || { product: "", slots: [] };
  const comparisonField = (i) => `
          <div class="gs-field">
            <div class="gs-label-row">
              <label for="gs-comp-${i}" class="gs-field-label">Comparison<span class="sr-only"> ${i} of ${COMPARISON_SLOTS}</span></label>
              ${fieldTag(i === 1)}
            </div>
            <input id="gs-comp-${i}" class="gs-input" type="url" inputmode="url" autocomplete="off" placeholder="https://comparison-site.com" value="${esc(saved.slots[i - 1] || "")}">
          </div>`;
  app.innerHTML = `
    <div class="gs">
      <header class="gs-head">
        <span class="plan-badge">Monitoring Plan</span>
        <h1>Compare Your Site Against Other Sites</h1>
        <p>Enter the websites to compare. Vettro reads each site's public pages the way a buyer's AI agent would, checks them against the same rulebook, and builds your Vettro Verdict and Competition ranking.</p>
        ${demoNote("Demo only: this form doesn't send or check anything yet.")}
      </header>
      <div class="gs-cols">
        <form class="gs-form" id="gs-form" novalidate>
          <section class="gs-card gs-product">
            <div class="gs-label-row">
              <label for="gs-product" class="gs-title">Your Product</label>
              ${fieldTag(true)}
            </div>
            <p class="gs-help" id="gs-product-help">The website for the product you want shortlisted. Use the page where buyers learn about it.</p>
            <input id="gs-product" class="gs-input gs-input-strong" type="url" inputmode="url" autocomplete="url" placeholder="https://yourcompany.com" aria-describedby="gs-product-help" value="${esc(saved.product)}">
          </section>
          <section class="gs-card" aria-labelledby="gs-comp-h">
            <h2 id="gs-comp-h" class="gs-title">Your Comparisons</h2>
            <p class="gs-help">Add up to four. Only the first is required.</p>
            <div class="gs-fields">${Array.from({ length: COMPARISON_SLOTS }, (_, i) => comparisonField(i + 1)).join("")}</div>
          </section>
          <div class="gs-actions">
            <p class="gs-help" id="gs-run-help">The button turns on once your product and your first comparison are filled in. Your mini-score runs with no human review.</p>
            <button type="submit" class="btn-dark" id="gs-run" aria-describedby="gs-run-help" disabled>Request My Free Mini-Score</button>
          </div>
        </form>
        <aside class="gs-side dark-card" aria-labelledby="gs-next-h">
          <h2 id="gs-next-h">What Happens Next</h2>
          <ol class="next-steps">${[
            ["We read each site.", "Only public, text-based pages are collected."],
            ["A simulated buyer checks each site against our rulebook.", "Which rules apply depends on what each site sells."],
            ["You get your mini-score.", "It runs with no human review and shows the count of gaps found and one example gap."],
          ].map(([lead, text], i) => `<li><span class="step-num" aria-hidden="true">${i + 1}</span><p><strong>${esc(lead)}</strong> ${esc(text)}</p></li>`).join("")}</ol>
        </aside>
      </div>
    </div>`;
  wireGetStarted();
}

// ---------- Get Started, screen 2: Report running. A still demo state: nothing advances on its own. ----------

// Switch to true to show the finished state: "View Vettro Verdict" becomes a teal link to the report.
const DEMO_REPORT_READY = false;
const SAMPLE_SITES = { product: "yourcompany.com", comparisons: ["comparison-one.com", "comparison-two.com"] };

function renderRunning() {
  document.title = "Report Running · Vettro";
  const sites = demoSites || SAMPLE_SITES;
  const rows = [
    { name: siteName(sites.product), product: true, status: ["met", "check", "Done"] },
    ...sites.comparisons.map((url, i) => ({ name: siteName(url), status: i === 0 ? ["partial", "half", "Checking Gates"] : ["neutral", "clock", "Queued"] })),
  ];
  const total = rows.length;
  const done = 1;
  const view = DEMO_REPORT_READY
    ? `<a class="button btn-ready" href="#report">View Vettro Verdict</a>`
    : `<button type="button" class="btn-wait" disabled>View Vettro Verdict</button>`;
  app.innerHTML = `
    <div class="gs">
      <header class="gs-head">
        <h1>Running Your Vettro Verdict Report</h1>
        <p>Each site is read, then checked against the same rulebook. Results open together when every site is done.</p>
        ${demoNote("Demo only: this screen shows what a running report will look like. Nothing is being checked.")}
      </header>
      <div class="gs-run">
        <section class="dark-card gs-progress" aria-labelledby="gs-prog-h">
          <div class="gs-prog-head">
            <h2 id="gs-prog-h">Progress</h2>
            <span class="gs-prog-count">${done} of ${total} sites complete</span>
          </div>
          <div class="gs-prog-row">
            <div class="gs-bar" role="progressbar" aria-label="Sites complete" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" aria-valuetext="${done} of ${total} sites complete">
              <span class="gs-bar-fill" style="width: ${(done / total) * 100}%"></span>
            </div>
            <!-- The shared eye-scan loader (BRAND.md section 9): the animation and its reduced-motion pulse live inside the SVG file. -->
            <img class="gs-robot" src="brand/loader-eye-scan-dark.svg" alt="" width="46" height="59">
          </div>
        </section>
        <p class="gs-thanks">Our agents are hard at work. Thank you for your patience.</p>
      </div>
      <section class="gs-card" aria-labelledby="gs-sites-h">
        <h2 id="gs-sites-h" class="gs-title">Sites in This Report</h2>
        <ul class="gs-sites">${rows.map((r) => `
          <li class="gs-site${r.product ? " is-product" : ""}">
            <span class="gs-site-name">${esc(r.name)}</span>
            ${chip(r.status[0], r.status[1], r.status[2])}
          </li>`).join("")}
        </ul>
      </section>
      <div class="gs-actions gs-actions-end">${view}</div>
    </div>`;
}

// The run button turns on once the product and the first comparison have any text. No other checks, no requests.
function wireGetStarted() {
  const form = document.getElementById("gs-form");
  const run = document.getElementById("gs-run");
  const product = document.getElementById("gs-product");
  const first = document.getElementById("gs-comp-1");
  const ready = () => Boolean(product.value.trim() && first.value.trim());
  const update = () => { run.disabled = !ready(); };
  form.addEventListener("input", update);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!ready()) return;
    const slots = Array.from({ length: COMPARISON_SLOTS }, (_, i) => document.getElementById(`gs-comp-${i + 1}`).value.trim());
    demoSites = { product: product.value.trim(), slots, comparisons: slots.filter(Boolean) };
    location.hash = "#get-started/running";
  });
  update();
}

// ---------- Sample report: the current Asana report as a PDF; reached only from Home ----------

function renderSample() {
  app.innerHTML = `
    <div class="page sample">
      <div class="page-title-row">
        <h1>Sample Report</h1>
        <a class="button button-secondary" href="${SAMPLE_PDF}" target="_blank" rel="noopener">Open the PDF</a>
      </div>
      <p class="sub">A Vettro Verdict Report for Asana, from a simulated, text-only run.</p>
      <p class="muted small">Run on placeholder rules with a practice-stage setup (Asana). Not the current rulebook.</p>
      <object class="sample-pdf card" data="${SAMPLE_PDF}" type="application/pdf" aria-label="Sample Vettro Verdict Report for Asana (PDF)">
        <p>Your browser can't show the PDF here. <a href="${SAMPLE_PDF}" target="_blank" rel="noopener">Open the sample report</a>.</p>
      </object>
    </div>`;
}

// ---------- Live Test: run 1 to 3 rules for a saved vendor through the model APIs ----------
// Reached at #live (Live Demo in the header). It calls /api/live (api/live.py). The pages are the saved ones in
// data/vendors; nothing is browsed. A live test covers some rules, so it shows no overall verdict.
// API keys are pasted in the AI Settings panel on this page (closed on load; old #settings links open it) and
// held in this page's memory only (never localStorage, sessionStorage or cookies): a reload or closing the tab
// clears them. They go to the function in request headers.

const LIVE_API = "api/live";
let liveOptions = null;  // { max_rules, label, requires_code, server_keys, vendors: [{ folder, name, rules }] }
let liveCode = "";
const liveKeys = { anthropicKey: "", openaiKey: "", anthropicModel: "", openaiModel: "", checked: null };
let liveKeysOpen = false;  // the AI Settings panel: closed on page load, kept open while it is in use
let liveSync = null;       // re-checks the Run Live Test button when the keys change

// "C3 Security Audit": rulebook names are sentence case, so they go through titleCase (BRAND.md section 7).
const liveRuleName = (r) => (r.name ? `${r.code ? `${r.code} ` : ""}${titleCase(r.name)}` : ruleName(r.rule_id || r.id));
const liveGroup = (tier) => (tier === "preferred" ? "Preferred" : "Required");
const liveHasKeys = () => Boolean(liveKeys.anthropicKey && liveKeys.openaiKey);
const liveKeysOk = () => Boolean(liveKeys.checked?.anthropic?.ok && liveKeys.checked?.openai?.ok);
const keyTail = (k) => (k.length >= 12 ? `ends in ${k.slice(-4)}` : "set");

// Only headers that have a value are sent. The keys never go in the address or the body.
function liveHeaders(extra = {}) {
  const h = { "content-type": "application/json", ...extra };
  if (liveKeys.anthropicKey) h["x-anthropic-key"] = liveKeys.anthropicKey;
  if (liveKeys.openaiKey) h["x-openai-key"] = liveKeys.openaiKey;
  if (liveKeys.anthropicModel) h["x-anthropic-model"] = liveKeys.anthropicModel;
  if (liveKeys.openaiModel) h["x-openai-model"] = liveKeys.openaiModel;
  if (liveCode.trim()) h["x-demo-code"] = liveCode.trim();
  return h;
}

function liveNotice(message, extra = "") {
  app.innerHTML = `
    <div class="page live">
      <div class="page-title-row"><h1>Live Test</h1></div>
      <p class="sub">${esc(message)}</p>
      ${extra}
      <p><a class="button button-secondary" href="#report/${encodeURIComponent(currentRunId || "")}">Use the Saved Report Instead</a></p>
    </div>`;
}

async function renderLive() {
  try {
    const res = await withLoader(fetch(LIVE_API, { cache: "no-store" }), "Checking the live test");
    if (!res.ok) throw new Error(String(res.status));
    liveOptions = await res.json();
  } catch {
    return liveNotice("Live testing is switched off or not reachable right now.");
  }
  const opts = liveOptions;
  app.innerHTML = `
    <div class="page live">
      <div class="page-title-row"><h1>Live Test</h1></div>
      <p class="sub">Pick a saved vendor and up to ${opts.max_rules} rules. A simulated seller and buyer answer them now, using only that vendor's saved public pages.</p>
      <p class="live-flags"><span class="sim"><span class="sim-dot" aria-hidden="true"></span>Simulated · Text Only</span>
        <span class="muted small">Unvalidated prototype. A live test shows no overall verdict, ranking or fix steps.</span></p>
      ${aiPanel()}
      <form class="gs-card live-form" id="live-form" novalidate>
        ${opts.requires_code ? `<div class="gs-field"><label for="live-code" class="gs-field-label">Demo Code</label>
          <input id="live-code" class="gs-input" type="password" autocomplete="off" value="${esc(liveCode)}"></div>` : ""}
        <div class="gs-field"><label for="live-vendor" class="gs-field-label">Vendor</label>
          <select id="live-vendor" class="gs-input">
            <option value="">Choose a vendor</option>
            ${opts.vendors.map((v) => `<option value="${esc(v.folder)}">${esc(v.name)}</option>`).join("")}
          </select></div>
        <fieldset class="live-rules" id="live-rules" disabled>
          <legend class="gs-field-label">Rules <span class="muted small">(choose up to ${opts.max_rules})</span></legend>
          <p class="muted small">Choose a vendor first.</p>
        </fieldset>
        <div class="gs-actions"><button type="submit" class="primary live-btn" id="live-run" disabled>Run Live Test</button></div>
      </form>
      <div id="live-out" aria-live="polite"></div>
    </div>`;
  wireLive();
}

function wireLive() {
  const form = document.getElementById("live-form");
  const code = document.getElementById("live-code");  // only when the server asks for a demo code
  const vendor = document.getElementById("live-vendor");
  const rules = document.getElementById("live-rules");
  const run = document.getElementById("live-run");
  const max = liveOptions.max_rules;
  wireAiPanel();
  const picked = () => [...rules.querySelectorAll("input:checked")].map((i) => i.value);
  const sync = () => {
    const n = picked().length;
    rules.querySelectorAll("input").forEach((i) => { i.disabled = !i.checked && n >= max; });
    run.disabled = !((liveHasKeys() || liveOptions.server_keys) && (!code || code.value.trim()) && vendor.value && n >= 1 && n <= max);
  };
  vendor.addEventListener("change", () => {
    const v = liveOptions.vendors.find((x) => x.folder === vendor.value);
    rules.disabled = !v;
    rules.innerHTML = `<legend class="gs-field-label">Rules <span class="muted small">(choose up to ${max})</span></legend>` + (v
      ? v.rules.map((r) => `<label class="live-rule"><input type="checkbox" value="${esc(r.id)}"> <span>${esc(liveRuleName(r))}</span> <span class="live-group">${liveGroup(r.tier)}</span></label>`).join("")
      : `<p class="muted small">Choose a vendor first.</p>`);
    sync();
  });
  rules.addEventListener("change", sync);
  liveSync = sync;
  code?.addEventListener("input", () => { liveCode = code.value; sync(); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (run.disabled) return;
    const body = { vendor: vendor.value, rules: picked() };
    const out = document.getElementById("live-out");
    // While it runs: the button turns gray and says so, and the eye-scan loader (BRAND.md section 9) is drawn
    // large enough for a room to see. Nothing shows for the first 300 ms.
    run.disabled = true;
    run.textContent = "Running Live Test";
    const name = vendor.options[vendor.selectedIndex]?.text || "the vendor";
    const n = body.rules.length;
    out.innerHTML = "";
    const show = setTimeout(() => {
      out.innerHTML = `<div class="vt-loader vt-reveal live-loader" role="status"><img src="brand/loader-eye-scan-light.svg" alt="" width="128" height="164">
        <span>Checking ${n} ${n === 1 ? "rule" : "rules"} on ${esc(name)}'s saved pages. This can take up to a minute.</span></div>`;
    }, 300);
    try {
      const res = await fetch(LIVE_API, { method: "POST", headers: liveHeaders(), body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "The live test failed.");
      out.innerHTML = liveResult(data);
      out.querySelector("h2")?.focus({ preventScroll: false });
    } catch (err) {
      out.innerHTML = `<div class="gs-card live-error" role="alert"><p><strong>${esc(err.message || "The live test failed.")}</strong></p>
        <p class="muted">Try again, or <a href="#report/${encodeURIComponent(currentRunId || "")}">open the saved report</a>.</p></div>`;
    } finally {
      clearTimeout(show);
      run.textContent = "Run Live Test";
      sync();
    }
  });
  sync();
}

// ---------- AI Settings: a panel on the Live Test page, closed on load ----------
// Same idea as a "Connect your AI service" page: keys are typed here, held in memory only, cleared from the
// fields once connected, and sent in headers with each live-test request. Old #settings links open it.

function settingsStatus() {
  if (liveKeysOk()) return { ok: true, text: "Connected", detail: "Both providers answered. You can run a live test." };
  if (liveKeys.checked) return { ok: false, text: "Check Failed", detail: "A provider said no. Fix the item below, then choose Test & Connect again." };
  if (liveHasKeys()) return { ok: false, text: "Keys Entered", detail: "Choose Test & Connect to check them." };
  if (liveOptions?.server_keys) return { ok: true, text: "Server Keys", detail: "The server supplies the keys. Paste your own to use them instead." };
  return { ok: false, text: "Not Connected", detail: "Add your keys first: enter both, then choose Test & Connect." };
}

function providerLine(name, r) {
  if (!r) return "";
  return r.ok
    ? `<li><strong>${esc(name)}:</strong> connected${r.model ? ` (${esc(r.model)})` : ""} in ${esc(String(r.seconds))} s.</li>`
    : `<li><strong>${esc(name)}:</strong> ${esc(r.error || "The check failed.")}</li>`;
}

function aiPanel() {
  const st = settingsStatus();
  const keyField = (id, label, have, help) => `
          <div class="gs-field">
            <label for="${id}" class="gs-field-label">${label}</label>
            <input id="${id}" class="gs-input" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore
              placeholder="${have ? `Key ${esc(keyTail(have))}` : "Paste the key"}" value="">
            <p class="gs-help">${help}</p>
          </div>`;
  // Optional: left blank, the function uses its default model (named in the placeholder).
  const modelField = (id, label, value, fallback) => `
          <div class="gs-field">
            <label for="${id}" class="gs-field-label">${label} <span class="muted small">(Optional)</span></label>
            <input id="${id}" class="gs-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${fallback ? `Blank uses ${esc(fallback)}` : "Exact model name"}" value="${esc(value)}">
          </div>`;
  return `
      <details class="gs-card live-ai" id="live-ai"${liveKeysOpen ? " open" : ""}>
        <summary class="live-ai-head">
          <span class="gs-field-label">AI Settings</span>
          <span class="live-ai-state"><span class="live-status${st.ok ? " ok" : ""}" id="set-status">${st.ok ? icon("check") : ""}${esc(st.text)}</span>${icon("caret")}</span>
        </summary>
        <div class="live-ai-body">
          <p class="small live-ai-detail" id="set-detail" role="status">${esc(st.detail)} Keys apply to this browser tab only.</p>
          <ul class="small live-check" id="set-check">${providerLine("Anthropic", liveKeys.checked?.anthropic)}${providerLine("OpenAI", liveKeys.checked?.openai)}</ul>
          <form id="set-form" class="live-form" novalidate>
            ${keyField("set-akey", "Anthropic API Key", liveKeys.anthropicKey, "Used by the seller agent. Your key is hidden and cleared from this field when you connect. To replace it, enter a new key.")}
            ${modelField("set-amodel", "Anthropic Model Name", liveKeys.anthropicModel, liveOptions?.default_models?.anthropic)}
            ${keyField("set-okey", "OpenAI API Key", liveKeys.openaiKey, "Used by the buyer agent. Same handling as the Anthropic key.")}
            ${modelField("set-omodel", "OpenAI Model Name", liveKeys.openaiModel, liveOptions?.default_models?.openai)}
            <div class="gs-actions live-actions">
              <button type="submit" class="primary live-btn" id="set-connect">Test &amp; Connect</button>
              <button type="button" class="button button-secondary" id="set-disconnect">Disconnect</button>
            </div>
          </form>
          <h3 class="live-ai-sub">Private to Your Session</h3>
          <ul class="small live-privacy">
            <li>Your keys are held in this tab's memory only. They are not saved in a cookie or in browser storage, and reloading or closing the tab clears them.</li>
            <li>Each live test sends the keys to Vettro's live-test function in request headers, over HTTPS. The function uses them for that request and does not store, log or return them.</li>
            <li>"Test &amp; Connect" makes one small request to each provider. Live tests then use those accounts' API allowance.</li>
            <li>Each provider receives the rule text and up to nine saved public page passages per rule. No personal or client data is sent.</li>
            <li>Disconnect clears the keys from this tab. They are never part of a report or a plan export.</li>
            <li>Use keys made for this demo, with a low spend limit, and delete them afterward.</li>
          </ul>
        </div>
      </details>`;
}

// Redraws the panel in place (the vendor and rules above keep their choices) and re-checks the run button.
function refreshAiPanel(message) {
  liveKeysOpen = true;
  document.getElementById("live-ai").outerHTML = aiPanel();
  wireAiPanel();
  if (message) document.getElementById("set-detail").textContent = message;
  document.getElementById("set-connect").focus();
  liveSync?.();
}

function wireAiPanel() {
  const panel = document.getElementById("live-ai");
  const form = document.getElementById("set-form");
  const inputs = { akey: "set-akey", okey: "set-okey", amodel: "set-amodel", omodel: "set-omodel" };
  const el = (k) => document.getElementById(inputs[k]);
  const detail = document.getElementById("set-detail");
  const btn = document.getElementById("set-connect");
  panel.addEventListener("toggle", () => { liveKeysOpen = panel.open; });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    // New text replaces what is held; empty key fields keep the held key.
    if (el("akey").value.trim()) liveKeys.anthropicKey = el("akey").value.trim();
    if (el("okey").value.trim()) liveKeys.openaiKey = el("okey").value.trim();
    liveKeys.anthropicModel = el("amodel").value.trim();
    liveKeys.openaiModel = el("omodel").value.trim();
    el("akey").value = ""; el("okey").value = "";  // cleared from the fields right away
    if (!liveHasKeys()) {
      detail.textContent = "Enter both keys first.";
      return;
    }
    // Model names are needed only when the server has no default for one of them.
    const defaults = liveOptions?.default_models || {};
    if (!(liveKeys.anthropicModel || defaults.anthropic) || !(liveKeys.openaiModel || defaults.openai)) {
      detail.textContent = "Enter both model names first.";
      return;
    }
    btn.disabled = true;
    document.getElementById("set-status").textContent = "Checking…";
    detail.textContent = "Checking both providers…";
    try {
      const res = await fetch(LIVE_API, { method: "POST", headers: liveHeaders(), body: JSON.stringify({ action: "check" }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || (res.status === 503 ? "Live testing is switched off." : "The check failed."));
      liveKeys.checked = data;
    } catch (err) {
      liveKeys.checked = null;
      return refreshAiPanel(err.message || "The check failed.");
    }
    refreshAiPanel();
  });

  document.getElementById("set-disconnect").addEventListener("click", () => {
    Object.assign(liveKeys, { anthropicKey: "", openaiKey: "", anthropicModel: "", openaiModel: "", checked: null });
    liveCode = "";
    refreshAiPanel("Disconnected. The keys are cleared from this tab.");
  });
}

function liveRow(r) {
  const head = `<div class="live-row-head"><h3>${esc(liveRuleName(r))}</h3><span class="live-group">${liveGroup(r.tier)}</span></div>`;
  if (r.state !== "done") {
    return `<article class="rule-card live-row">${head}<p>${esc(r.error || "No result.")}</p><p class="muted small">No verdict was recorded for this rule.</p></article>`;
  }
  const held = r.status === "not_retrieved";
  return `
    <article class="rule-card live-row">
      ${head}
      <p class="live-chips">${statusChip(r)}<span class="muted small">${r.quotes_verified} of ${r.quotes_total} ${r.quotes_total === 1 ? "quote" : "quotes"} verified</span></p>
      ${r.buyer_pass_overruled ? `<p class="live-note"><strong>The buyer said pass, but no quote could be verified, so this is not Met.</strong></p>` : ""}
      ${held ? `<p class="live-note"><strong>Needs page check.</strong> A saved page the seller wasn't given may hold this. Check the page before telling a vendor to publish it.</p>` : ""}
      ${r.answer ? `<p><span class="label">Seller's Answer</span><br>${esc(r.answer)}</p>` : ""}
      ${r.quotes.map((q) => `<blockquote class="mono live-quote"><span class="muted small">${q.verified ? "Verified" : "Not verified: " + esc(q.reason)} · ${esc(pageName(q.source))}</span><br>${esc(q.text)}</blockquote>`).join("")}
      ${r.buyer_reason ? `<p><span class="label">AI Buyer's Note</span><br>${esc(r.buyer_reason)}</p>` : ""}
    </article>`;
}

function liveResult(d) {
  return `
    <section class="live-result" aria-labelledby="live-h">
      <h2 id="live-h" tabindex="-1">${esc(d.vendor)}: ${d.rules_run} of ${d.rules_in_rulebook} rules</h2>
      <p class="live-flags"><span class="sim"><span class="sim-dot" aria-hidden="true"></span>Simulated · Text Only</span>
        <span class="muted small">Live test · ${esc(when(d.ran_at))} · ${d.totals.calls} model calls · ${d.totals.wall_seconds} s</span></p>
      ${d.rules.map(liveRow).join("")}
      <p class="muted small">Nothing here was published, sent or scored against human labels. A live test is not a full report.</p>
    </section>`;
}

// ---------- Methods: the gates and how they're rated ----------
// The gates come from the rulebook the Methods page explains (index.json "methods_rulebook"), using
// each rule's front-facing "methods" copy. Edit that copy in config/rulebooks/, not here.

function gateBody(g) {
  return `
          ${g.knockout ? `<p class="gate-flag"><strong>Dealbreaker.</strong> If its key evidence is missing, the agent may leave the vendor off the list. If only the other details are missing, the gate is Incomplete and the vendor stays on the list with gaps.</p>` : ""}
          <div><span class="label">The Question</span><p>${esc(g.headline)}</p></div>
          ${g.looks.length ? `<div><span class="label">What the Agent Looks For</span><ul class="gate-looks">${g.looks.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
          ${g.short ? `<div><span class="label">Where Vendors Fall Short</span><p>${esc(g.short)}</p></div>` : ""}`;
}

// Each gate is a native <details>, closed by default; the title is the toggle (keyboard and
// screen-reader support come with the element), and the chevron turns when it opens.
// Every collapsed gate card on Methods is the same height: each card's toggle gets the height of the
// tallest one, measured again when the page width changes (names and descriptors wrap differently).
let gateHeadObserver = null;
function equalizeGateHeads() {
  const heads = [...app.querySelectorAll(".methods .gate-acc-head")];
  if (!heads.length) return;
  heads.forEach((h) => { h.style.minHeight = ""; });
  const tallest = Math.max(...heads.map((h) => h.getBoundingClientRect().height));
  heads.forEach((h) => { h.style.minHeight = `${Math.ceil(tallest)}px`; });
}
function wireGateHeads() {
  if (gateHeadObserver) gateHeadObserver.disconnect();
  let width = 0;
  gateHeadObserver = new ResizeObserver(([entry]) => {
    const w = Math.round(entry.contentRect.width);
    if (w !== width) { width = w; equalizeGateHeads(); }  // width only: opening a card doesn't re-measure
  });
  const page = app.querySelector(".methods");
  if (page) gateHeadObserver.observe(page);
  document.fonts.ready.then(equalizeGateHeads);
}

function gateAccordion(g) {
  return `
        <details class="rule-card gate-card gate-acc">
          <summary class="gate-acc-head"><h4>${esc(g.name)}</h4>${g.note ? `<span class="gate-acc-note">${esc(g.note)}</span>` : ""}<span class="chev" aria-hidden="true"></span></summary>
          <div class="gate-acc-body">${gateBody(g)}
          </div>
        </details>`;
}

// Two columns of accordion cards (one on phones). Each card sizes to its own content, so opening one
// never stretches its neighbour.
const methodsCards = (gates) => `<div class="methods-cards methods-acc">${gates.map(gateAccordion).join("")}</div>`;

// One container per group. The dealbreakers (knockout gates) get their own Midnight Ink container above
// the teal Required one, so the fills escalate Preferred (Mint) → Required (Teal) → Dealbreakers (Ink).
function methodsContainer(kind, label, gates) {
  if (!gates.length) return "";
  return `
        <div class="group group-${kind} methods-group" role="group" aria-labelledby="m-${kind}-h">
          <div class="group-head"><h3 id="m-${kind}-h">${esc(label)}</h3><span class="group-count">${gates.length} ${gates.length === 1 ? "gate" : "gates"}</span></div>
          ${methodsCards(gates)}
        </div>`;
}

function methodsGroup(kind, gates, intro) {
  if (!gates.length) return "";
  const knock = kind === "must" ? gates.filter((g) => g.knockout) : [];
  return `
      <section class="page-sec" aria-labelledby="m-${kind}">
        <h2 id="m-${kind}">${GROUP_LABELS[kind]} Gates</h2>
        <p class="sub">${esc(intro)}</p>
        ${methodsContainer("dealbreak", "Dealbreakers", knock)}
        ${methodsContainer(kind, GROUP_LABELS[kind], gates.filter((g) => !knock.includes(g)))}
      </section>`;
}

function renderMethods() {
  const gates = methodsModel(INDEX);
  app.innerHTML = `
    <div class="page methods">
      <h1>Methods</h1>

      <section class="page-sec" aria-labelledby="m-how">
        <h2 id="m-how">How the Gates Work</h2>
        <p class="sub">A buyer's AI agent can only shortlist what it can verify. Vettro checks the things a regulated buying team's agent looks for, called gates, and asks one question of each: does your public website prove it?</p>
        <ul class="tile-grid tile-grid-2">${[
          ["Built for regulated buyers.", "Every report checks the same core gates, plus the healthcare or fintech gates that apply to you and up to two gates built from what your own customers checked before signing. The rulebook has 20 rules. Each vendor is checked against the ones that apply; the fintech set is 15. Healthcare rules are written and will be run on a vendor soon."],
          ["Fit, then trust, then commercial.", "The agent works the way a buying team does: do you serve organizations like theirs, do you clear their security and compliance bar, then price and availability."],
          ["Dealbreakers, Required and Preferred.", "Miss a dealbreaker and a buyer's AI may leave the vendor off the list. Miss another Required gate and you stay on it with a gap to fix. Preferred gates add detail and break ties."],
          ["Every finding quotes your own site.", "Proof counts only when it's on a public page an agent can read. Each quote is checked against the page it cites, and the report shows whether it was verified."],
        ].map(([lead, text]) => `<li class="card tile"><strong class="tile-lead">${esc(lead)}</strong>${esc(text)}</li>`).join("")}</ul>
      </section>

      ${methodsGroup("must", gates.must, "Miss a dealbreaker's key evidence and the vendor is Off the Shortlist. Miss any other Required gate and the vendor is On the Shortlist, With Gaps.")}
      ${methodsGroup("nice", gates.nice, "These don't decide the verdict on their own. They show how much proof you offer beyond the basics, and they separate vendors who both clear the Required gates.")}

      <section class="page-sec" aria-labelledby="m-ratings">
        <h2 id="m-ratings">What the Ratings Mean</h2>
        <div class="card"><div class="scroll"><table class="ratings">
          <thead><tr><th scope="col">Verdict</th><th scope="col">When</th><th scope="col">What It Means for the Shortlist</th></tr></thead>
          <tbody>
            <tr><th scope="row">${verdictText("shortlisted")}</th><td>Every dealbreaker is Met, no Required gate is Not Met, and the required score is at least 75%.</td><td>The agent can shortlist you on the evidence it found.</td></tr>
            <tr><th scope="row">${verdictText("shortlisted_with_gaps")}</th><td>Every dealbreaker's key evidence is there, but the vendor falls short of the bar above.</td><td>You stay on the list, and the buyer will come back with questions. The counts show how many gaps remain.</td></tr>
            <tr><th scope="row">${verdictText("rejected")}</th><td>A dealbreaker's key evidence is missing.</td><td>A buyer's AI may leave you off the list on the evidence it found. The report names the deciding rule, the first gate to fix.</td></tr>
            <tr><th scope="row">${verdictText("pending_review")}</th><td>A dealbreaker's evidence wasn't retrieved or collected, or the buyer agent and the evidence check disagree on it.</td><td>No verdict yet. A person checks the page first.</td></tr>
          </tbody>
        </table></div></div>
        <p class="muted small">Beside each verdict, the counts show how many gates are Met in each group: Dealbreakers, Other Required and Preferred.</p>
        <p class="sub">Each gate has an evidence standard made of elements, such as a named audit report and its audit period. A gate is Met when its core elements and enough of the others are found in quotes verified on the page they cite, and the buyer agent agrees.</p>
        <div class="card"><div class="scroll"><table class="ratings">
          <thead><tr><th scope="col">Rating</th><th scope="col">What It Means</th><th scope="col">Effect</th></tr></thead>
          <tbody>
            <tr><th scope="row">${chip("met", "check", "Met")}</th><td>The core evidence and enough supporting elements were found on a public page, backed by verified quotes. A Met gate can still list a supporting element worth adding.</td><td>Counts in full toward the required score.</td></tr>
            <tr><th scope="row">${chip("partial", "half", "Incomplete")}</th><td>Some of the evidence was found, but a core element is missing, or a stated audit date is more than a year old.</td><td>Counts as half. The report names what's missing.</td></tr>
            <tr><th scope="row">${chip("not-met", "x", "Not Met")}</th><td>None of the evidence was found on the pages checked, or the quotes offered couldn't be verified on the page they cite.</td><td>Counts as zero.</td></tr>
            <tr><th scope="row">${chip("none", "dash", "Needs Page Check")}</th><td>The page that likely holds the proof was collected, but our search didn't surface it. Not Collected means the page wasn't collected at all.</td><td>Not counted against you. We check the page and confirm the result before the report is released.</td></tr>
          </tbody>
        </table></div></div>
        <p class="muted small">For a gate that Needs Page Check, the report holds the suggested fixes for a page check and shows that note instead of the steps. The required score is Met as 1 and Incomplete as half, over the dealbreakers and Required gates that have a result.</p>
        <p>For each gate, the report lists one step for each missing or out-of-date element of evidence, up to three, even when the gate is Met. The steps are fixed text from the rulebook, so the same gap always gets the same advice.</p>
      </section>

      <section class="page-sec" aria-labelledby="m-limits">
        <h2 id="m-limits">Known Limitations</h2>
        ${leadList([
          ["It's a simulation.", "Reports are marked simulated and text-only. They show whether the proof exists on your public pages, not what a particular buyer decided."],
          ["It reads public text.", "The agent works from the text of your public pages. A gate counts only when the proof is written there in plain words."],
          ["It's not a security audit.", "The report shows what your public pages say. It is not a security assessment, a compliance certification or legal advice."],
          ["Model notes are labeled.", "Each gate may carry a short AI buyer's note written by a model. It sits apart from the quoted evidence and is labeled as AI."],
        ])}
      </section>
    </div>`;
  wireGateHeads();
}

// ---------- About Vettro (placeholder) ----------

// ---------- FAQ (#faq): its own page, linked from the footer only ----------

function renderFaq() {
  app.innerHTML = `
    <div class="stack faq-page">
      <header class="page-head">
        <h1>FAQ</h1>
      </header>
      <div class="card faq">${FAQ.map(([q, a]) => `
        <details class="faq-item">
          <summary><span>${esc(q)}</span>${icon("caret")}</summary>
          <p>${esc(a)}</p>
        </details>`).join("")}
      </div>
    </div>`;
}

function renderAbout() {
  app.innerHTML = `
    <div class="stack about">
      <header class="page-head">
        <h1>About Vettro</h1>
      </header>
      <section class="card" aria-labelledby="h-pitch">
        <span class="label">The Pitch</span>
        <h2 id="h-pitch" class="sr-only">Elevator Pitch</h2>
        <p class="pull">Buyers in regulated markets increasingly use AI tools to research vendors, and they must confirm specific facts before they sign. Our Vettro Verdict Report shows whether your public website states those facts clearly enough for a buyer's AI to confirm them, how you compare with your competition, and what to publish where it can't. With Vettro, make sure the facts your buyers need are easy to confirm.</p>
      </section>
      <section class="card" aria-labelledby="h-team">
        <h2 id="h-team">Who Built It</h2>
        <dl class="details">
          <div><dt>Group</dt><dd>Graduate Group 4</dd></div>
          <div><dt>Class</dt><dd>AI Applications in Marketing Strategy, Prof. Mike Tadesse</dd></div>
          <div><dt>Team</dt><dd>Samira Albattah, Kuanchen Chen, Chris Clarke, Tommaso Lami, Meredith Newman, Costas Pavlou</dd></div>
        </dl>
        <h3>Roles</h3>
        <ul>
          <li>Kuanchen Chen: labels and evaluation</li>
          <li>Meredith Newman: system and runs</li>
          <li>Chris Clarke: rulebook</li>
          <li>Samira Albattah and Tommaso Lami: recruiting</li>
          <li>Costas Pavlou: economics</li>
        </ul>
      </section>
      <section class="card" aria-labelledby="h-not-real">
        <h2 id="h-not-real">What Is Not Real</h2>
        <ul>
          <li>Placeholder rules: the rulebook is not yet confirmed with real buyers.</li>
          <li>A practice vendor, used only to tune the keyword baseline and never scored.</li>
          <li>Synthetic pages for the test cases, built by the team and never published.</li>
          <li>The release review: a person checking each report before release is proposed, not yet in place.</li>
        </ul>
      </section>
      <section class="card" aria-labelledby="h-data">
        <h2 id="h-data">Your Data</h2>
        <p>Only rule text and public page text go to the model providers, Anthropic and OpenAI. In a live test, the API keys pasted in the Live Test's AI Settings panel are used for that request only and are never stored or logged. Nothing is sent to buyers.</p>
      </section>
    </div>`;
}

// ---------- Routing: #<view>/<run id> ----------

function setNav(view) {
  const runPath = encodeURIComponent(currentRunId || "");
  document.getElementById("nav-report").href = `#report/${runPath}`;
  // Run History belongs to Vettro Verdict; old #settings links open Live Test
  const active = view === "history" ? "report" : view === "settings" ? "live" : view;
  document.querySelectorAll("#site-menu a[data-nav], .footband a[data-nav]").forEach((a) =>
    a.dataset.nav === active ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  document.title = PAGE_TITLES[view] || "Vettro";
  // The run picker belongs to the report pages only.
  document.querySelector(".runbar").hidden = !(view === "report" || view === "history");
  const run = INDEX.runs.find((x) => x.run_id === currentRunId);
  document.getElementById("switch-label").textContent = run ? `${run.vendor} · ${shortDate(run.timestamp)}` : "No runs yet";
}

// ---------- Header menus: run switcher and About and help ----------

function runMenuItems() {
  const recent = INDEX.runs.slice(0, RECENT_RUNS).map((run) => {
    const viewing = run.run_id === currentRunId;
    return `
    <li role="none"><a role="menuitem" href="#report/${encodeURIComponent(run.run_id)}"${viewing ? ' aria-current="true"' : ""}>
      <span class="menu-run"><strong>${esc(run.vendor)}</strong><span class="muted small">${esc(when(run.timestamp))}</span></span>
      <span class="menu-run-status">${viewing ? `<span class="tag tag-accent">Viewing Now</span>` : ""}${verdictText(run.decision)}</span>
    </a></li>`;
  }).join("");
  return `${recent}<li role="none" class="menu-sep"><a role="menuitem" href="#history">All Runs</a></li>`;
}

// A menu button: Enter, Space or ArrowDown opens; arrows, Home and End move; Escape closes and returns focus.
function setupMenu(button, menu, fill) {
  const items = () => [...menu.querySelectorAll('[role="menuitem"]')];
  const close = (refocus) => {
    if (menu.hidden) return;
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (refocus) button.focus();
  };
  const open = (focusLast = false) => {
    if (fill) menu.innerHTML = fill();
    menu.hidden = false;
    button.setAttribute("aria-expanded", "true");
    const list = items();
    const current = list.find((el) => el.getAttribute("aria-current") === "true");
    (focusLast ? list[list.length - 1] : current || list[0])?.focus();
  };
  button.addEventListener("click", () => (menu.hidden ? open() : close(true)));
  button.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); open(); }
    if (e.key === "ArrowUp") { e.preventDefault(); open(true); }
  });
  menu.addEventListener("keydown", (e) => {
    const list = items();
    const i = list.indexOf(document.activeElement);
    const go = (j) => { e.preventDefault(); list[(j + list.length) % list.length].focus(); };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(list.length - 1);
    else if (e.key === "Escape") { e.preventDefault(); close(true); }
    else if (e.key === "Tab") close(false);
    else if (e.key === " " && document.activeElement.tagName === "A") { e.preventDefault(); document.activeElement.click(); }
  });
  menu.addEventListener("click", (e) => { if (e.target.closest('[role="menuitem"]')) close(false); });
  document.addEventListener("click", (e) => { if (!e.target.closest(".menu-wrap") || !button.parentElement.contains(e.target)) close(false); });
}

// ---------- Site menu: the header list on wide screens, a menu under the teal band on phones ----------

const PHONE = window.matchMedia("(max-width: 767px)");
function setupSiteMenu() {
  const toggle = document.getElementById("nav-toggle");
  const list = document.getElementById("site-menu");
  let opener = null;
  const isOpen = () => document.body.classList.contains("nav-open");
  const close = (refocus) => {
    if (!isOpen()) return;
    document.body.classList.remove("nav-open");
    toggle.setAttribute("aria-expanded", "false");
    if (PHONE.matches) homeLink.setAttribute("aria-expanded", "false");
    if (refocus && opener) opener.focus();
    opener = null;
  };
  const open = (from) => {
    opener = from;
    document.body.classList.add("nav-open");
    toggle.setAttribute("aria-expanded", "true");
    homeLink.setAttribute("aria-expanded", "true");
    (list.querySelector('[aria-current="page"]') || list.querySelector("a")).focus();
  };
  // On phones the logo opens the menu (Home is in it); on wider screens it is a plain link to Home.
  const phoneLogo = () => {
    if (PHONE.matches) {
      homeLink.setAttribute("aria-controls", "site-menu");
      homeLink.setAttribute("aria-expanded", String(isOpen()));
      homeLink.setAttribute("aria-label", "Vettro: open the menu");
    } else {
      ["aria-controls", "aria-expanded", "aria-label"].forEach((a) => homeLink.removeAttribute(a));
      close(false);
    }
  };
  toggle.addEventListener("click", () => (isOpen() ? close(true) : open(toggle)));
  homeLink.addEventListener("click", (e) => {
    if (!PHONE.matches) return;
    e.preventDefault();
    isOpen() ? close(true) : open(homeLink);
  });
  list.addEventListener("click", (e) => { if (e.target.closest("a")) close(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && isOpen()) { e.preventDefault(); close(true); } });
  document.addEventListener("click", (e) => {
    if (isOpen() && !list.contains(e.target) && !toggle.contains(e.target) && !homeLink.contains(e.target)) close(false);
  });
  // Some browsers skip media-query change events when the window is resized, so resize checks too.
  let wasPhone = PHONE.matches;
  const onWidth = () => {
    if (!PHONE.matches) close(false);  // the menu only exists on phones
    if (PHONE.matches !== wasPhone) { wasPhone = PHONE.matches; phoneLogo(); }
  };
  PHONE.addEventListener("change", onWidth);
  window.addEventListener("resize", onWidth);
  phoneLogo();
}

// Eye-scan loader (BRAND.md section 9): nothing for the first 300 ms; once shown, it stays at least 600 ms.
async function withLoader(promise, label) {
  let shownAt = 0;
  const timer = setTimeout(() => {
    app.innerHTML = `<span class="vt-loader vt-reveal page-loader" role="status"><img src="brand/loader-eye-scan-light.svg" alt="" width="64" height="82"><span>${esc(label)}</span></span>`;
    shownAt = performance.now();
  }, 300);
  try {
    return await promise;
  } finally {
    clearTimeout(timer);
    if (shownAt) await new Promise((done) => setTimeout(done, Math.max(0, 600 - (performance.now() - shownAt))));
  }
}

let renderSeq = 0;

async function render() {
  const seq = ++renderSeq;  // a newer render wins if the view changes while a report is loading
  const old = decodeURIComponent(location.hash).match(/^#plan(?:\/([^/]*))?/);  // the Plan page moved into Insights
  if (old) history.replaceState(null, "", `#report/${encodeURIComponent(old[1] || currentRunId || "")}`);
  const oldCompare = /^#compare\b/.test(decodeURIComponent(location.hash));  // Competition moved onto Vettro Verdict
  if (oldCompare) history.replaceState(null, "", `#report/${encodeURIComponent(currentRunId || "")}`);
  const oldEv = decodeURIComponent(location.hash).match(/^#evidence(?:\/([^/]*))?(?:\/([^/]*))?/);  // Evidence moved onto Vettro Verdict
  if (oldEv) {
    const rule = oldEv[2] || "";
    history.replaceState(null, "", `#report/${encodeURIComponent(oldEv[1] || currentRunId || "")}${rule ? `/${encodeURIComponent(rule)}` : ""}`);
  }
  const route = parseRoute(decodeURIComponent(location.hash), VIEWS);
  if (route.runId && INDEX.runs.some((r) => r.run_id === route.runId)) currentRunId = route.runId;
  setNav(route.view);
  app.classList.toggle("main-wide", route.view === "report");  // Vettro Verdict: the left pane sits at the window edge
  if (spy && route.view !== "report") { spy.disconnect(); spy = null; window.removeEventListener("scroll", spyAtBottom); }
  if (gateHeadObserver && route.view !== "methods") { gateHeadObserver.disconnect(); gateHeadObserver = null; }
  if (route.view === "history") return renderHistory();
  if (route.view === "about") return renderAbout();
  if (route.view === "faq") return renderFaq();
  if (route.view === "home") return renderHome();
  if (route.view === "get-started") return renderGetStarted(route.runId);  // "#get-started/running" is the second screen
  if (route.view === "methods") return renderMethods();
  if (route.view === "sample") return renderSample();
  if (route.view === "live") return renderLive();
  if (route.view === "settings") {  // AI Settings is a panel on Live Test now: old links open it there
    liveKeysOpen = true;
    location.replace("#live");
    return;
  }
  if (!currentRunId) {
    app.innerHTML = `<p class="muted">No runs yet. Run <code>python -m src.simulate &lt;vendor&gt;</code>, then <code>python -m src.report</code>.</p>`;
    return;
  }
  let r;
  try {
    r = await withLoader(getReport(currentRunId), "Loading the report");
  } catch (e) {
    if (seq === renderSeq) app.innerHTML = `<p class="error">Could not load this run: ${esc(e.message)}</p>`;
    return;
  }
  if (seq !== renderSeq) return;
  renderReport(r);
  if (route.anchor) openEvidenceRule(route.anchor);
  else if (oldEv) document.getElementById("sec-evidence")?.scrollIntoView({ block: "start" });
  else if (oldCompare) document.getElementById("sec-competition")?.scrollIntoView({ block: "start" });
}

// "#report/<run id>/<rule id>": open that rule's evidence and bring it into view.
function openEvidenceRule(ruleId) {
  const heading = document.getElementById(`ev-${ruleId}`);
  const card = heading?.closest("details");
  if (!card) return;
  card.open = true;
  card.scrollIntoView({ block: "start" });
  card.querySelector("summary").focus({ preventScroll: true });
}

async function init() {
  try {
    INDEX = await withLoader(getJSON("data/index.json"), "Loading runs");
  } catch (e) {
    app.innerHTML = `<p class="error">Could not load data/index.json. Run <code>python -m src.report</code>, then serve this folder: <code>python -m http.server 8000 -d dashboard</code>.</p>`;
    return;
  }
  currentRunId = INDEX.runs[0]?.run_id || null;  // newest first
  setupMenu(switchBtn, document.getElementById("run-menu"), runMenuItems);
  setupSiteMenu();
  window.addEventListener("hashchange", () => {
    animateNow = true;
    window.scrollTo(0, 0);
    render().then(() => { if (!parseRoute(decodeURIComponent(location.hash), VIEWS).anchor) app.focus({ preventScroll: true }); });
  });
  render();
}

init();
