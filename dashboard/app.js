// Reads saved runs from data/ and renders the Friction Report, a Vettro feature. No build step, no framework.
// Review decisions are kept in this browser (localStorage).
// Display helpers (rule names, status chips, the deciding rule) live in helpers.js.

const {
  GROUP_LABELS, byGateOrder, titleCase, verdictWord, ruleName, ruleStatus, decidingRule, verdictLabel, quoteCounts, decidingSentence, runCounts, parseRoute,
  SKIP_REASONS, gateKey, stepDecision, reviewProgress, canGeneratePlan, planModel, ruleGroups, verdictSummary, ordinal, rankVendors, standings,
} = window.Dash;

const REVIEW_KEY = "gtm-sandbox-reviews";
const VIEWS = ["report", "history", "about"];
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
const verdictChip = (decision) => decision === "shortlisted"
  ? chip("met", "check", verdictLabel(decision)) : chip("not-met", "x", verdictLabel(decision));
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

// ---------- Friction Findings (run report): orient, then verdict, then rules, fixes and evidence (REPORT-LAYOUT.md) ----------

const longWhen = (iso) => {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${date}, ${time}`;
};
const shortDate = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Context lines: right-aligned at the top of the page, just above the Verdict box; Friction Findings only.
function contextBlock(r, animate) {
  return `
    <div class="context-block strip-inner${animate ? " vt-reveal" : ""}" style="--i:2">
      <span><strong>AI Buyer for: ${esc(r.vendor)}</strong></span>
      <span>${esc(longWhen(r.timestamp))}</span>
      <span class="sim"><span class="sim-dot" aria-hidden="true"></span>Simulated · Text Only</span>
    </div>`;
}

// Verdict and ranking: two Midnight Ink panels side by side (Verdict left, 2:1), each titled above its box.
function rankPanel(r, animate) {
  const rank = rankVendors(INDEX);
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
      <p class="rank-how">Ranked by required gates met, then rules met. Ties share a rank.</p>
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
      <h1 id="h-hero" class="headline" tabindex="-1">${verdictWord(v.decision)}</h1>
      <p class="lede">${esc(s.sentence)}</p>
      <button type="button" class="see-why" aria-expanded="false" aria-controls="why-text">See Why ${icon("caret")}</button>
      <div id="why-text" class="why-text" hidden><p>${esc(decidingSentence(r))}</p></div>
      <ul class="scoreboard">
        <li><span class="num">${v.must_have_coverage.met} of ${v.must_have_coverage.total}</span><span class="lbl">Required Met</span></li>
        <li><span class="num">${v.rule_coverage.met} of ${v.rule_coverage.total}</span><span class="lbl">Rules Met</span></li>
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
function groupShell(kind, id, rules, inner, attrs = "") {
  const met = rules.filter((x) => x.met).length;
  return `
    <section class="group group-${kind}" aria-labelledby="${id}"${attrs}>
      <div class="group-head"><h3 id="${id}">${GROUP_LABELS[kind]}</h3><span class="group-count">${met} of ${rules.length} met</span></div>
      ${inner}
    </section>`;
}

// The page's rules split into the two groups, each in the canonical gate order.
const splitRules = (r) => ({ must: byGateOrder(r.rules.filter((x) => x.must_have)), nice: byGateOrder(r.rules.filter((x) => !x.must_have)) });

function groupBox(kind, title, rules, met, r, deciding, i, animate) {
  if (!rules.length) return "";
  const cards = rules.map((x) => `
      <li class="rule-card${x.rule_id === deciding ? " deciding" : ""}">
        ${x.rule_id === deciding ? `<div class="rule-top">${decidingFlag}</div>` : ""}
        <a class="rule-link" href="#report/${encodeURIComponent(r.run_id)}/${encodeURIComponent(x.rule_id)}" data-rule="${esc(x.rule_id)}">${esc(ruleName(x.rule_id))}</a>
        ${statusChip(x)}
      </li>`).join("");
  return `
    <section class="group group-${kind}${animate ? " vt-reveal" : ""}" aria-labelledby="g-${kind}" style="--i:${i}; --n:${rules.length}">
      <div class="group-head"><h3 id="g-${kind}">${title}</h3><span class="group-count">${met} of ${rules.length} met</span></div>
      <ul class="group-cards">${cards}</ul>
    </section>`;
}

function groupedRules(r, animate) {
  const g = ruleGroups(r);
  return `
  <section class="rules-section" id="sec-rules" aria-labelledby="h-rules">
    <h2 id="h-rules">Requirements</h2>
    <p class="sub">A vendor passes only when it meets every required gate.</p>
    <div class="groups${animate ? " animate-groups" : ""}" style="--max:${Math.max(g.must.length, g.nice.length)}">
      ${groupBox("must", GROUP_LABELS.must, g.must, g.mustMet, r, g.deciding, 2, animate)}
      ${groupBox("nice", GROUP_LABELS.nice, g.nice, g.niceMet, r, g.deciding, 3, animate)}
    </div>
    <p class="next"><a class="text-link" href="#sec-evidence" data-jump="sec-evidence">See the Evidence ↓</a></p>
  </section>`;
}

// The PDF's rule summary: Required and Preferred containers, cards in the canonical order; the deciding rule is flagged.
function pdfRuleGroups(r) {
  const deciding = decidingRule(r);
  const cards = (rules) => rules.map((x) => {
    const isDeciding = deciding && deciding.rule_id === x.rule_id;
    return `
      <article class="rule-card${isDeciding ? " deciding" : ""}">
        ${isDeciding ? `<div class="rule-top">${decidingFlag}</div>` : ""}
        <h4>${esc(ruleName(x.rule_id))}</h4>
        ${statusChip(x)}
      </article>`;
  }).join("");
  const g = splitRules(r);
  return `
    <div class="pd-rules">
      ${["must", "nice"].filter((k) => g[k].length).map((k) => groupShell(k, `pd-g-${k}`, g[k],
        `<div class="pd-cards" style="grid-template-columns: repeat(${g[k].length}, minmax(0, 1fr))">${cards(g[k])}</div>`,
        ` style="flex: ${g[k].length} 1 0"`)).join("")}
    </div>`;
}

// ---------- Improvement steps: Add to plan, or Skip with a reason ----------

function decisionChip(entry) {
  const d = stepDecision(entry);
  if (d.status === "In plan") return `${chip("plan", "check", "Added to Plan")}`;
  if (d.status === "Skipped") {
    return chip("skipped", "skip", `Skipped · ${SKIP_REASONS[d.skip_reason]}`);
  }
  return chip("neutral", "circle", "To Review");
}

function decisionButtons(entry) {
  const d = stepDecision(entry);
  if (d.status === "In plan") return `<button type="button" data-act="unplan" class="primary">Added to Plan · Remove</button>`;
  if (d.status === "Skipped") return `<button type="button" data-act="restore">Restore</button>`;
  return `<button type="button" data-act="plan" class="primary">Add to Plan</button>
          <button type="button" data-act="skip" aria-expanded="false">Skip</button>`;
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
        <span class="step-num" aria-hidden="true">${n}</span>
        <div class="step-body">
          <div class="step-head">
            ${step.part_name ? `<span class="label">Missing: ${esc(titleCase(step.part_name))}</span>` : `<span class="label">Not Quotable Yet</span>`}
            ${decisionChip(s)}
          </div>
          <p class="fix-text">${esc(text)}</p>
          ${s.edited_text ? `<p class="muted small">Edited by reviewer. Original: ${esc(step.text)}</p>` : ""}
          ${s.note && stepDecision(s).status !== "To review" ? `<p class="muted small step-note">Note: ${esc(s.note)}</p>` : ""}
          <div class="actions">
            ${decisionButtons(s)}
          </div>
          ${stepDecision(s).status === "To review" ? skipRow(s) : ""}
        </div>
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

function whatToFix(r) {
  const mine = loadReviews()[r.run_id] || {};
  // A result chip that opens the rule's card in the Evidence section below.
  const evidenceChip = (x) => `<a class="chip-link" href="#report/${encodeURIComponent(r.run_id)}/${encodeURIComponent(x.rule_id)}" data-rule="${esc(x.rule_id)}"><span class="sr-only">See the evidence for ${esc(ruleName(x.rule_id))}: </span>${statusChip(x)}</a>`;
  const progress = reviewProgress(r, mine);
  const fixFor = (id) => r.improvements.find((g) => g.rule_id === id && g.steps.length);
  // An unmet required gate gets its steps; every other gate gets one row with its result chip.
  const gateItem = (x) => {
    const g = fixFor(x.rule_id);
    if (!g) {
      // Only an agent error gets a note; a met gate shows just its chip.
      const note = x.verdict === null || x.verdict === undefined ? `<span class="muted small">No verdict: an agent error, so re-run this gate</span>` : "";
      const added = stepDecision(mine[gateKey(x.rule_id)]).status === "In plan";
      return `
    <li class="gate-row" data-step="${esc(gateKey(x.rule_id))}">
      <span class="gate-row-name">${esc(ruleName(x.rule_id))}</span>
      <span class="done-note">${evidenceChip(x)}${note}
        ${added ? `<button type="button" data-act="unplan" class="primary">Added to Plan · Remove</button>`
                : `<button type="button" data-act="plan">Add to Plan</button>`}</span>
    </li>`;
    }
    const count = progress.gates.find((p) => p.rule_id === g.rule_id);
    return `
    <li class="fix gate">
      <div class="fix-head">
        <h4 class="gate-title">${esc(ruleName(g.rule_id))}</h4>
        <span class="tag tag-fail">Fix First</span>
        <span class="muted small">${count.decided} of ${count.total} decided</span>
        ${statusChip(x)}
      </div>
      <ol class="steps">${g.steps.map((st, i) => stepItem(st, i + 1, mine[st.id] || {})).join("")}</ol>
      <details class="why"><summary>Why the Buyer Agent Flagged It</summary><p><span class="label">Buyer's Note (Model Text)</span> ${esc(g.buyer_reason || "—")}</p></details>
    </li>`;
  };
  const g = splitRules(r);
  const anyFix = r.improvements.some((x) => x.steps.length);
  const groups = ["must", "nice"].filter((k) => g[k].length)
    .map((k) => groupShell(k, `fx-g-${k}`, g[k], `<ul class="gate-items">${g[k].map(gateItem).join("")}</ul>`)).join("");
  return `
  <section class="card" id="sec-fix" aria-labelledby="h-fix">
    <h2 id="h-fix">Insights</h2>
    <p class="sub">For each required gate that isn't met: one step per missing part of the evidence standard, up to three. Steps are fixed text from the rulebook, so no model writes them. Add each step to your plan, or skip it with a reason.</p>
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
    : `<p class="muted">Not defined yet. Interviewer 2 sets the definition; it will be a heuristic we define, not a validated measure.</p>`;
  return `<section class="card dashed" aria-labelledby="h-density"><h2 id="h-density">Information Density</h2>${body}</section>`;
}

function runDetails(r) {
  const d = r.run_details;
  const source = r.synthetic ? "Synthetic data, marked as such." : "Real public pages collected for this run.";
  const practice = r.role === "practice" ? " Practice vendor: used to tune the keyword baseline, never scored." : "";
  return `
  <details class="card run-details">
    <summary><h2 id="h-details">Run Details</h2>${icon("caret")}</summary>
    <p class="muted">${source}${practice}</p>
    <dl class="details">
      <div><dt>Seller</dt><dd>${esc(r.models.seller)} via ${esc(r.providers.seller)}</dd></div>
      <div><dt>Buyer</dt><dd>${esc(r.models.buyer)} via ${esc(r.providers.buyer)}</dd></div>
      <div><dt>Model Calls</dt><dd>${d.calls}</dd></div>
      <div><dt>Tokens</dt><dd>${d.input_tokens.toLocaleString()} in · ${d.output_tokens.toLocaleString()} out</dd></div>
      <div><dt>Time</dt><dd>${d.wall_seconds} s</dd></div>
      <div><dt>Estimated Cost</dt><dd>${d.list_cost_usd === null ? "—" : `$${d.list_cost_usd}`}<span class="muted small block">${esc(d.cost_note)}</span></dd></div>
      <div><dt>Run ID</dt><dd class="mono">${esc(r.run_id)}</dd></div>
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
        // While skipping, Skip takes the primary color and Add to plan steps back.
        skipBtn.classList.toggle("primary", open);
        planBtn.classList.toggle("primary", !open);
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
      ${contextBlock(r, animate)}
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
}

// Wide tables scroll inside their card: an edge fade shows there is more to the right, and a line
// marks the pinned Rank and Vendor columns once the table has scrolled.
function wireScrollCues() {
  app.querySelectorAll(".scroll-frame").forEach((frame) => {
    const box = frame.querySelector(".scroll");
    const update = () => {
      frame.classList.toggle("more-right", box.scrollLeft + box.clientWidth < box.scrollWidth - 1);
      frame.classList.toggle("scrolled", box.scrollLeft > 0);
    };
    box.addEventListener("scroll", update, { passive: true });
    new ResizeObserver(update).observe(box);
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
      <div class="fix-head"><h4>${esc(ruleName(g.rule_id))}</h4>${statusChip(row(g.rule_id))}</div>
      <div class="actions"><button type="button" data-act="unplan">Remove</button></div>
    </li>` : `
    <li class="plan-gate">
      <div class="fix-head"><h4>${esc(ruleName(g.rule_id))}</h4>${statusChip(row(g.rule_id))}</div>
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
          <span class="muted small">${esc(ruleName(s.rule_id))}</span>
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

function planDocument(r, mine, generated, opts = {}) {
  const { heading = "Improvement Plan", intro = "", showSkipped = true } = opts;
  const model = planModel(r, mine);
  const v = r.verdict;
  const row = (id) => r.rules.find((x) => x.rule_id === id);
  const gates = model.inPlan.map((g) => g.kind === "line" ? `
    <section class="pd-gate pd-line"><div class="pd-gate-head"><h3>${esc(ruleName(g.rule_id))}</h3>${statusChip(row(g.rule_id))}</div></section>` : `
    <section class="pd-gate">
      <div class="pd-gate-head"><h3>${esc(ruleName(g.rule_id))}</h3>${statusChip(row(g.rule_id))}</div>
      ${g.buyer_reason ? `<p class="pd-reason"><span class="label">Buyer's Note (Model Text)</span>${esc(g.buyer_reason)}</p>` : ""}
      <ol class="pd-steps">${g.steps.map((s) => `
        <li><p>${esc(s.text)}</p>${s.note ? `<p class="pd-note">Reviewer's note: ${esc(s.note)}</p>` : ""}</li>`).join("")}</ol>
    </section>`).join("");
  const skipped = model.skipped.map((s) => `
    <li><p><strong>${esc(ruleName(s.rule_id))}:</strong> ${esc(s.text)}</p>
      <p class="pd-note">Reason: ${esc(s.reason_label)}${s.note ? `. Reviewer's note: ${esc(s.note)}` : ""}</p></li>`).join("");
  return `
    <article class="pd">
      <header class="pd-head">
        <img class="pd-logo" src="brand/logo-light.svg" alt="Vettro" width="144">
        <h1>${heading}</h1>
        <p class="pd-meta">${esc(r.vendor)} · run ${esc(when(r.timestamp))}<br><span class="mono">${esc(r.run_id)}</span></p>
      </header>
      ${pdfRuleGroups(r)}
      <p class="pd-verdict"><strong>${verdictLabel(v.decision)}</strong> · ${v.must_have_coverage.met} of ${v.must_have_coverage.total} required met · ${v.rule_coverage.met} of ${v.rule_coverage.total} rules met</p>
      ${intro ? `<p class="pd-intro">${intro}</p>` : ""}
      <h2>In the Plan</h2>
      ${gates || `<p>Nothing was added.</p>`}
      ${showSkipped ? `<h2>Skipped</h2>
      ${skipped ? `<ul class="pd-skipped">${skipped}</ul>` : `<p>No steps were skipped.</p>`}` : ""}
      <footer class="pd-foot">
        <p>Simulated buyer and seller, text only. Steps are fixed text from the rulebook, with reviewer edits. Nothing here was published or scored. Confirm each change against the live site.</p>
        <p>Generated ${esc(generated.toLocaleDateString([], { dateStyle: "long" }))}.</p>
      </footer>
    </article>`;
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
        heading: "Full Report", showSkipped: false,
        intro: "Every recommended step is included, whatever was decided in Insights." })
    : planDocument(r, mine, generated);
  await Promise.all([document.fonts.ready, ...[...root.querySelectorAll("img")].map((img) => img.decode().catch(() => {}))]);
  const title = document.title;
  document.title = `Vettro ${full ? "Full Report" : "Improvement Plan"}, ${r.vendor}, ${isoDate(r.timestamp)}`;
  document.body.classList.add("printing-plan");
  window.addEventListener("afterprint", () => {
    document.title = title;
    document.body.classList.remove("printing-plan");
    root.innerHTML = "";
    render();
  }, { once: true });
  window.print();
}

// ---------- Evidence ----------

function quoteItems(rule) {
  if (!rule.quotes.length) {
    return `<p class="muted">${rule.published === false ? "The seller said this is not published on the vendor's pages." : "No quotes were given."}</p>`;
  }
  return `<ul class="quote-list">${rule.quotes.map((q) => `
    <li class="${q.verified ? "ok" : "bad"}">
      <span class="q-icon" role="img" aria-label="${q.verified ? "Verified on the cited page" : "Not verified"}">${icon(q.verified ? "check" : "x")}</span>
      <span class="q-text mono">“${esc(q.text)}”${q.verified ? "" : `<span class="q-why">Not verified: ${esc(q.reason)}</span>`}</span>
      <span class="q-source mono">${esc(q.source)}</span>
    </li>`).join("")}</ul>`;
}

// Evidence: every quote per rule, checked against its cited page; on the Friction Findings page under Insights.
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
        <h4 id="ev-${esc(x.rule_id)}">${esc(ruleName(x.rule_id))}</h4>
        <span class="muted small">${x.quotes.length} ${x.quotes.length === 1 ? "quote" : "quotes"}</span>
        ${isDeciding ? decidingFlag : ""}
        <span class="push">${statusChip(x)}</span>
        <span class="chev" aria-hidden="true"></span>
      </summary>
      <div class="ev-body">
        ${quoteItems(x)}
        ${x.buyer_reason ? `<p class="buyer-note${isDeciding ? " pull" : ""}"><span class="label">Buyer's Note (Model Text)</span> ${esc(x.buyer_reason)}</p>` : ""}
      </div>
    </details>`;
  };
  const g = splitRules(r);
  const cards = ["must", "nice"].filter((k) => g[k].length)
    .map((k) => groupShell(k, `ev-g-${k}`, g[k], `<div class="ev-cards">${g[k].map(card).join("")}</div>`)).join("");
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

function renderHistory() {
  const rows = INDEX.runs.map((run) => {
    const c = runCounts(run);
    const viewing = run.run_id === currentRunId;
    return `
    <li class="h-row${viewing ? " viewing" : ""}">
      <div class="h-main">
        <div class="h-title"><strong>${esc(run.vendor)}</strong>${viewing ? `<span class="tag tag-accent">Viewing Now</span>` : ""}</div>
        <div class="muted small">${esc(when(run.timestamp))}</div>
        <div class="mono small muted">${esc(run.run_id)}</div>
      </div>
      ${verdictChip(run.decision)}
      <dl class="h-stats">
        <div><dt>Required Met</dt><dd>${c.mustMet}/${c.mustTotal}</dd></div>
        <div><dt>Rules Met</dt><dd>${c.met}/${c.total}</dd></div>
      </dl>
      <a class="button" href="#report/${encodeURIComponent(run.run_id)}" aria-label="Open report for ${esc(run.vendor)}, ${esc(when(run.timestamp))}">Open Report</a>
    </li>`;
  }).join("");
  app.innerHTML = `
    <div class="stack">
      <header class="page-head">
        <h1>Run History</h1>
        <span class="chip chip-neutral">${INDEX.runs.length} ${INDEX.runs.length === 1 ? "Run" : "Runs"}</span>
      </header>
      <section class="card">
        ${rows ? `<ul class="history">${rows}</ul>` : `<p class="muted">No runs yet.</p>`}
      </section>
    </div>`;
}

// ---------- Competition (on Friction Findings, under Insights): one row per vendor, sorted by rank ----------

function competitionSection() {
  const rows = standings(INDEX);
  const ranked = rows.some((x) => x.rank !== null);
  const mine = INDEX.runs.find((x) => x.run_id === currentRunId)?.vendor_folder;  // the vendor this report is about
  const rules = byGateOrder(INDEX.rules, (rule) => rule.id);
  const head = rules.map((rule) => `<th scope="col">${esc(ruleName(rule.id))}</th>`).join("");
  // Group row: one Required and one Preferred container over their gate columns.
  const span = (kind) => {
    const n = rules.filter((rule) => (kind === "must") === Boolean(rule.must_have)).length;
    return n ? `<th scope="colgroup" colspan="${n}" class="col-group"><span class="col-group-box group-${kind}">${GROUP_LABELS[kind]}</span></th>` : "";
  };
  const body = rows.map((v) => {
    const isMine = v.folder === mine;
    const rank = v.rank === null ? "—" : `${v.tied ? "Tied " : ""}${ordinal(v.rank)}`;
    const cells = rules.map((rule) => {
      const cell = v.run?.rules[rule.id];
      return cell ? `<td>${statusChip(cell)}</td>` : `<td class="muted">—</td>`;
    }).join("");
    const result = v.run ? verdictChip(v.run.decision) : `<span class="muted">Not run yet</span>`;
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
      <p class="sub">Each vendor's latest run against the same buyer rulebook, ranked by verdict, then required gates met, then rules met; ties share a rank.${ranked ? "" : " Ranks appear once at least 2 vendors have complete runs."} monday.com is the practice vendor for tuning the keyword baseline and is never ranked.</p>
    </div>
    <div class="card"><div class="scroll-frame"><div class="scroll"><table class="compare">
      <thead>
        <tr class="group-row"><td class="pin pin-1" colspan="2"></td>${span("must")}${span("nice")}<td></td></tr>
        <tr><th scope="col" class="pin pin-1">Rank</th><th scope="col" class="pin pin-2">Vendor</th>${head}<th scope="col">Result</th></tr>
      </thead>
      <tbody>${body}</tbody>
    </table></div></div></div>
  </section>`;
}

// ---------- About Vettro (placeholder) ----------

function renderAbout() {
  app.innerHTML = `
    <div class="stack about">
      <header class="page-head">
        <h1>About Vettro</h1>
      </header>
      <section class="card" aria-labelledby="h-pitch">
        <span class="label">The Pitch</span>
        <h2 id="h-pitch" class="sr-only">Elevator Pitch</h2>
        <p class="pull">Software buyers increasingly have an AI agent screen vendors without your sales team ever knowing about it, and our Friction Report shows you whether your public website gives that agent enough proof to shortlist you, and how you rank against your competition, with practical ideas to improve. With Vettro, ensure your product is the obvious choice to an agentic buyer.</p>
      </section>
      <section class="card" aria-labelledby="h-team">
        <h2 id="h-team">Who Built It</h2>
        <dl class="details">
          <div><dt>Group</dt><dd>Graduate Group 4</dd></div>
          <div><dt>Class</dt><dd>AI Applications in Marketing Strategy</dd></div>
        </dl>
      </section>
      <p class="muted small">Placeholder page. More about the team and the method will go here.</p>
    </div>`;
}

// ---------- Routing: #<view>/<run id> ----------

function setNav(view) {
  const runPath = encodeURIComponent(currentRunId || "");
  homeLink.href = `#report/${runPath}`;
  document.getElementById("tab-about").setAttribute("aria-current", view === "about" ? "page" : "false");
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
      <span class="menu-run-status">${viewing ? `<span class="tag tag-accent">Viewing Now</span>` : ""}${verdictChip(run.decision)}</span>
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
  const oldCompare = /^#compare\b/.test(decodeURIComponent(location.hash));  // Competition moved onto Friction Findings
  if (oldCompare) history.replaceState(null, "", `#report/${encodeURIComponent(currentRunId || "")}`);
  const oldEv = decodeURIComponent(location.hash).match(/^#evidence(?:\/([^/]*))?(?:\/([^/]*))?/);  // Evidence moved onto Friction Findings
  if (oldEv) {
    const rule = oldEv[2] || "";
    history.replaceState(null, "", `#report/${encodeURIComponent(oldEv[1] || currentRunId || "")}${rule ? `/${encodeURIComponent(rule)}` : ""}`);
  }
  const route = parseRoute(decodeURIComponent(location.hash), VIEWS);
  if (route.runId && INDEX.runs.some((r) => r.run_id === route.runId)) currentRunId = route.runId;
  setNav(route.view);
  if (spy && route.view !== "report") { spy.disconnect(); spy = null; window.removeEventListener("scroll", spyAtBottom); }
  if (route.view === "history") return renderHistory();
  if (route.view === "about") return renderAbout();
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
  window.addEventListener("hashchange", () => {
    animateNow = true;
    window.scrollTo(0, 0);
    render().then(() => { if (!parseRoute(decodeURIComponent(location.hash), VIEWS).anchor) app.focus({ preventScroll: true }); });
  });
  render();
}

init();
