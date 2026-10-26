// Reads saved runs from data/ and renders the Friction Report, a Vettro feature. No build step, no framework.
// Review decisions are kept in this browser (localStorage) and exported as review_log.json.
// Display helpers (rule names, status chips, the deciding rule) live in helpers.js.

const {
  ruleName, ruleStatus, decidingRule, verdictLabel, quoteCounts, decidingSentence, runCounts, sortFixes, parseRoute,
  SKIP_REASONS, stepDecision, reviewProgress, canGeneratePlan, planModel,
} = window.Dash;

const REVIEW_KEY = "gtm-sandbox-reviews";
const VIEWS = ["report", "evidence", "plan", "compare", "history", "about"];

let INDEX = null;
let animateNow = true;  // reveal motion plays once per page visit, not on every re-render after a decision
let currentRunId = null;
const reports = {};

const app = document.getElementById("app");
const homeLink = document.getElementById("home-link");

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
};
const icon = (name) => `<svg class="ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name]}</svg>`;
const STATUS_ICON = { met: "check", partial: "half", "not-met": "x", none: "dash" };

function chip(kind, iconName, label) {
  return `<span class="chip chip-${kind}">${icon(iconName)}${esc(label)}</span>`;
}
function statusChip(rule) {
  const s = ruleStatus(rule);
  return chip(s.key, STATUS_ICON[s.key], s.label);
}
const verdictChip = (decision) => decision === "shortlisted"
  ? chip("met", "check", verdictLabel(decision)) : chip("not-met", "x", verdictLabel(decision));
const typeTag = (mustHave) => `<span class="tag">${mustHave ? "Must-have" : "Nice-to-have"}</span>`;
const decidingFlag = `<span class="tag tag-fail">${icon("flag")}Deciding factor</span>`;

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

// ---------- Run report ----------

function hero(r) {
  const v = r.verdict;
  const q = quoteCounts(r.rules);
  const source = r.synthetic ? "Synthetic data, marked as such." : "Real public pages collected for this run.";
  const practice = r.role === "practice" ? " Practice vendor: used to tune the keyword baseline, never scored." : "";
  return `
  <section class="hero" aria-labelledby="h-hero">
    <p class="eyebrow label">${esc(r.vendor)} · ${esc(when(r.timestamp))} · ${r.rules.length} rules checked</p>
    <div class="verdict-row"><h1 id="h-hero" class="headline">${verdictLabel(v.decision)}</h1><span class="vt-dark verdict-chip${animateNow ? " vt-reveal" : ""}">${verdictChip(v.decision)}</span></div>
    <p class="lede">${esc(decidingSentence(r))}</p>
    <dl class="stats">
      <div><dt>Must-haves met</dt><dd>${v.must_have_coverage.met}/${v.must_have_coverage.total}</dd></div>
      <div><dt>Rules met</dt><dd>${v.rule_coverage.met}/${v.rule_coverage.total}</dd></div>
      <div><dt>Quotes verified</dt><dd>${q.verified}/${q.total}</dd></div>
    </dl>
    <p class="hero-note">Simulated buyer and seller, text only. ${source}${practice}</p>
  </section>`;
}

// One card per rule: type tag, name, status chip; the rule that decided a rejection is flagged.
function ruleCardItems(r, animate = false) {
  const deciding = decidingRule(r);
  return r.rules.map((x, i) => {
    const isDeciding = deciding && deciding.rule_id === x.rule_id;
    const motion = animate ? ` vt-reveal" style="--i:${Math.min(i + 1, 7)}` : "";  // verdict chip is --i:0; never above 7
    return `
    <article class="rule-card${isDeciding ? " deciding" : ""}${motion}">
      <div class="rule-top">${typeTag(x.must_have)}${isDeciding ? decidingFlag : ""}</div>
      <h3>${esc(ruleName(x.rule_id))}</h3>
      ${statusChip(x)}
    </article>`;
  }).join("");
}

function ruleCards(r) {
  const cards = ruleCardItems(r, animateNow);
  return `
  <section class="card" aria-labelledby="h-rules">
    <h2 id="h-rules">How it did, rule by rule</h2>
    <p class="sub">A vendor passes only when it meets every must-have.</p>
    <div class="rule-grid">${cards}</div>
    <a class="text-link" href="#evidence/${encodeURIComponent(r.run_id)}">See the quotes behind each result →</a>
  </section>`;
}

// ---------- Improvement steps: Add to plan, or Skip with a reason ----------

function decisionChip(entry) {
  const d = stepDecision(entry);
  if (d.status === "In plan") return `${chip("plan", "check", "Added to plan")}`;
  if (d.status === "Skipped") {
    return chip("skipped", "skip", `Skipped · ${SKIP_REASONS[d.skip_reason]}`);
  }
  return chip("neutral", "circle", "To review");
}

function decisionButtons(entry) {
  const d = stepDecision(entry);
  if (d.status === "In plan") return `<button type="button" data-act="unplan" class="primary">Added to plan · Remove</button>`;
  if (d.status === "Skipped") return `<button type="button" data-act="restore">Restore</button>`;
  return `<button type="button" data-act="plan" class="primary">Add to plan</button>
          <button type="button" data-act="skip" aria-expanded="false">Skip</button>`;
}

// Pick a reason, add an optional note, then confirm. A skip without a reason is never recorded.
function skipRow(s) {
  return `
          <div class="skip-row" hidden role="group" aria-label="Skip this step">
            <span class="skip-label">Skip because:</span>
            ${Object.entries(SKIP_REASONS).map(([key, label]) =>
              `<button type="button" class="reason" data-act="pick-reason" data-reason="${key}" aria-pressed="false"><span class="pressed-ico">${icon("check")}</span>${esc(label)}</button>`).join("")}
            <label class="note">Note (optional)<input type="text" value="${esc(s.note || "")}"></label>
            <div class="skip-confirm">
              <button type="button" class="primary" data-act="confirm-skip" aria-disabled="true">Skip step</button>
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
            ${step.part_name ? `<span class="label">Missing: ${esc(step.part_name)}</span>` : `<span class="label">Not quotable yet</span>`}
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
      <button type="button" class="primary gen-plan" aria-disabled="${can.ok ? "false" : "true"}" aria-describedby="${id}">Generate plan PDF</button>
      <span class="muted small" id="${id}">${can.ok ? "In the print dialog, choose Save as PDF." : esc(can.reason)}</span>
      ${generated ? `<span class="muted small block plan-last">Last plan generated ${esc(when(generated))}.</span>` : ""}
    </div>`;
}

function whatToFix(r) {
  const mine = loadReviews()[r.run_id] || {};
  const row = (id) => r.rules.find((x) => x.rule_id === id);
  const progress = reviewProgress(r, mine);
  const gates = sortFixes(r.improvements);
  const blocks = gates.filter((g) => g.steps.length).map((g) => {
    const count = progress.gates.find((p) => p.rule_id === g.rule_id);
    return `
    <li class="fix gate">
      <div class="fix-head">
        <h3>${esc(ruleName(g.rule_id))}</h3>
        <span class="tag tag-fail">Must-have · fix first</span>
        <span class="muted small">${count.decided} of ${count.total} decided</span>
        ${statusChip(row(g.rule_id))}
      </div>
      <ol class="steps">${g.steps.map((st, i) => stepItem(st, i + 1, mine[st.id] || {})).join("")}</ol>
      <details class="why"><summary>Why the buyer flagged it</summary><p><span class="label">Buyer's note (model text)</span> ${esc(g.buyer_reason || "—")}</p></details>
    </li>`;
  }).join("");
  const done = gates.filter((g) => !g.steps.length).map((g) => {
    const note = g.verdict === null ? "No verdict: an agent error, so re-run this gate" : "No steps needed";
    return `<li><span>${esc(ruleName(g.rule_id))} <span class="muted small">· Must-have</span></span><span class="done-note">${statusChip(row(g.rule_id))}<span class="muted small">${note}</span></span></li>`;
  }).join("");
  const nice = r.rules.filter((x) => !x.must_have).map((x) =>
    `<li><span>${esc(ruleName(x.rule_id))} <span class="muted small">· Nice-to-have</span></span><span class="done-note">${statusChip(x)}<span class="muted small">Status only</span></span></li>`).join("");
  return `
  <section class="card" aria-labelledby="h-fix">
    <h2 id="h-fix">What to fix</h2>
    <p class="sub">For each must-have gate that isn't met: one step per missing part of the evidence standard, up to three. Steps are fixed text from the rulebook, so no model writes them. Add each step to your plan, or skip it with a reason.</p>
    ${blocks ? `<ul class="fixes">${blocks}</ul>` : `<p class="muted">Nothing to fix: every must-have gate was met.</p>`}
    ${done || nice ? `<ul class="plain gate-list">${done}${nice}</ul>` : ""}
    ${planButton(r, mine, "fix")}
  </section>`;
}

function density(r) {
  const d = r.density;
  const body = d.defined
    ? `<p class="big">${esc(d.value)}</p><p class="muted">${esc(d.definition)}</p>
       ${d.low_specificity_sentences.length ? `<ul class="plain">${d.low_specificity_sentences.map((s) => `<li><mark>${esc(s)}</mark></li>`).join("")}</ul>` : ""}`
    : `<p class="muted">Not defined yet. Interviewer 2 sets the definition; it will be a heuristic we define, not a validated measure.</p>`;
  return `<section class="card dashed" aria-labelledby="h-density"><h2 id="h-density">Information density</h2>${body}</section>`;
}

function runDetails(r) {
  const d = r.run_details;
  return `
  <section class="card" aria-labelledby="h-details">
    <h2 id="h-details">Run details</h2>
    <dl class="details">
      <div><dt>Seller</dt><dd>${esc(r.models.seller)} via ${esc(r.providers.seller)}</dd></div>
      <div><dt>Buyer</dt><dd>${esc(r.models.buyer)} via ${esc(r.providers.buyer)}</dd></div>
      <div><dt>Model calls</dt><dd>${d.calls}</dd></div>
      <div><dt>Tokens</dt><dd>${d.input_tokens.toLocaleString()} in · ${d.output_tokens.toLocaleString()} out</dd></div>
      <div><dt>Time</dt><dd>${d.wall_seconds} s</dd></div>
      <div><dt>Estimated cost</dt><dd>${d.list_cost_usd === null ? "—" : `$${d.list_cost_usd}`}<span class="muted small block">${esc(d.cost_note)}</span></dd></div>
      <div><dt>Run id</dt><dd class="mono">${esc(r.run_id)}</dd></div>
    </dl>
  </section>`;
}

function exportBar() {
  return `
  <div class="export-bar">
    <button type="button" id="export" class="primary">Export review_log.json</button>
    <span class="muted small" id="save-note">Decisions are saved in this browser only. Export them to keep a record.</span>
  </div>`;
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
    saveNote.textContent = ok ? "Saved in this browser. Export to keep a record." : "This browser won't save decisions. Export before leaving the page.";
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
  const exportBtn = document.getElementById("export");
  if (exportBtn) exportBtn.addEventListener("click", () => exportLog(r, loadReviews()[r.run_id] || {}));
}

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

function renderReport(r) {
  app.classList.toggle("animate", animateNow);
  app.innerHTML = `
    <div class="stack">
      ${hero(r)}
      ${ruleCards(r)}
      ${whatToFix(r)}
      <div class="row-2">${density(r)}${runDetails(r)}</div>
      ${exportBar()}
    </div>`;
  animateNow = false;
  wireSteps(r);
}

// ---------- Plan tab ----------

function renderPlan(r) {
  const mine = loadReviews()[r.run_id] || {};
  const model = planModel(r, mine);
  const p = reviewProgress(r, mine);
  const row = (id) => r.rules.find((x) => x.rule_id === id);
  const inPlan = model.inPlan.map((g) => `
    <li class="plan-gate">
      <div class="fix-head"><h3>${esc(ruleName(g.rule_id))}</h3>${statusChip(row(g.rule_id))}</div>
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
  app.innerHTML = `
    <div class="stack">
      <header class="page-head">
        <h1>Plan</h1>
        <p class="sub">${esc(r.vendor)} · ${esc(when(r.timestamp))}. Steps you add from What to fix collect here.</p>
        ${p.total ? `<span class="chip chip-neutral">${p.decided} of ${p.total} ${p.total === 1 ? "step" : "steps"} decided</span>` : ""}
      </header>
      <section class="card" aria-labelledby="h-in-plan">
        <h2 id="h-in-plan">Steps in the plan</h2>
        ${inPlan ? `<ul class="plain plan-list">${inPlan}</ul>` : `<p class="muted">No steps were added${p.total ? " yet. Add steps from What to fix on the Friction Report." : "."}</p>`}
      </section>
      <section class="card" aria-labelledby="h-skipped">
        <h2 id="h-skipped">Skipped</h2>
        ${skipped ? `<ul class="plain skip-list">${skipped}</ul>` : `<p class="muted">No steps skipped.</p>`}
      </section>
      ${p.total ? "" : `<p class="muted">Nothing to plan: every must-have gate was met.</p>`}
      ${planButton(r, mine, "plan")}
    </div>`;
  wireSteps(r);
}

// ---------- Plan PDF: assembled by code, printed by the browser ----------

const isoDate = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function planDocument(r, mine, generated) {
  const model = planModel(r, mine);
  const v = r.verdict;
  const row = (id) => r.rules.find((x) => x.rule_id === id);
  const gates = model.inPlan.map((g) => `
    <section class="pd-gate">
      <div class="pd-gate-head"><h3>${esc(ruleName(g.rule_id))}</h3>${statusChip(row(g.rule_id))}</div>
      ${g.buyer_reason ? `<p class="pd-reason"><span class="label">Buyer's note (model text)</span>${esc(g.buyer_reason)}</p>` : ""}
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
        <h1>Improvement plan</h1>
        <p class="pd-meta">${esc(r.vendor)} · run ${esc(when(r.timestamp))}<br><span class="mono">${esc(r.run_id)}</span></p>
      </header>
      <div class="pd-rules" style="grid-template-columns: repeat(${r.rules.length}, minmax(0, 1fr))">${ruleCardItems(r)}</div>
      <p class="pd-verdict"><strong>${verdictLabel(v.decision)}</strong> · ${v.must_have_coverage.met} of ${v.must_have_coverage.total} must-haves met</p>
      <h2>Steps in the plan</h2>
      ${gates || `<p>No steps were added.</p>`}
      <h2>Skipped</h2>
      ${skipped ? `<ul class="pd-skipped">${skipped}</ul>` : `<p>No steps were skipped.</p>`}
      <footer class="pd-foot">
        <p>Simulated buyer and seller, text only. Steps are fixed text from the rulebook, with reviewer edits. Nothing here was published or scored. Confirm each change against the live site.</p>
        <p>Generated ${esc(generated.toLocaleDateString([], { dateStyle: "long" }))}.</p>
      </footer>
    </article>`;
}

async function generatePlan(r) {
  const all = loadReviews();
  const mine = all[r.run_id] || (all[r.run_id] = {});
  const generated = new Date();
  mine._meta = { ...(mine._meta || {}), plan_generated_at: generated.toISOString() };
  saveReviews(all);
  const root = document.getElementById("print-root");
  root.innerHTML = planDocument(r, mine, generated);
  await Promise.all([document.fonts.ready, ...[...root.querySelectorAll("img")].map((img) => img.decode().catch(() => {}))]);
  const title = document.title;
  document.title = `Vettro improvement plan, ${r.vendor}, ${isoDate(r.timestamp)}`;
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

function renderEvidence(r) {
  const q = quoteCounts(r.rules);
  const deciding = decidingRule(r);
  const cards = r.rules.map((x) => {
    const s = ruleStatus(x);
    const isDeciding = deciding && deciding.rule_id === x.rule_id;
    return `
    <details class="card evidence-card${isDeciding ? " deciding" : ""}">
      <summary class="ev-head">
        <span class="status-dot dot-${s.key}" aria-hidden="true">${icon(STATUS_ICON[s.key])}</span>
        <h2 id="ev-${esc(x.rule_id)}">${esc(ruleName(x.rule_id))}</h2>
        ${typeTag(x.must_have)}
        <span class="muted small">${x.quotes.length} ${x.quotes.length === 1 ? "quote" : "quotes"}</span>
        ${isDeciding ? decidingFlag : ""}
        <span class="push">${statusChip(x)}</span>
        <span class="chev" aria-hidden="true"></span>
      </summary>
      <div class="ev-body">
        ${quoteItems(x)}
        ${x.buyer_reason ? `<p class="buyer-note${isDeciding ? " pull" : ""}"><span class="label">Buyer's note (model text)</span> ${esc(x.buyer_reason)}</p>` : ""}
      </div>
    </details>`;
  }).join("");
  const transcript = r.rules.map((x) => `
    <details class="t-row">
      <summary><span>${esc(ruleName(x.rule_id))}</span>${statusChip(x)}</summary>
      <dl>
        <dt>Buyer asked</dt><dd>${esc(x.question)}</dd>
        <dt>Seller answered</dt><dd>${x.published === false ? "<em>Not published.</em> " : ""}${esc(x.answer || x.error || "")}</dd>
        <dt>Buyer's judgment (model text)</dt><dd>${esc(x.verdict || "no verdict")}: ${esc(x.buyer_reason || "")}</dd>
        ${x.follow_up ? `<dt>Buyer's follow-up (model text)</dt><dd>${esc(x.follow_up)}</dd>` : ""}
        <dt>Passages the seller saw</dt><dd class="mono small">${esc(x.passages.join(", "))}</dd>
      </dl>
    </details>`).join("");
  const allOk = q.total > 0 && q.verified === q.total;
  app.innerHTML = `
    <div class="stack">
      <header class="page-head">
        <h1>Evidence</h1>
        <p class="sub">${esc(r.vendor)} · ${esc(when(r.timestamp))}. Every quote below was checked against the page it cites.</p>
        ${chip(allOk ? "met" : "partial", allOk ? "check" : "half", `${q.verified} of ${q.total} quotes verified`)}
      </header>
      ${cards}
      <section class="card" aria-labelledby="h-transcript">
        <h2 id="h-transcript">Transcript</h2>
        ${transcript}
      </section>
    </div>`;
}

// ---------- Run history ----------

function renderHistory() {
  const rows = INDEX.runs.map((run) => {
    const c = runCounts(run);
    const viewing = run.run_id === currentRunId;
    return `
    <li class="h-row${viewing ? " viewing" : ""}">
      <div class="h-main">
        <div class="h-title"><strong>${esc(run.vendor)}</strong>${viewing ? `<span class="tag tag-accent">Viewing now</span>` : ""}</div>
        <div class="muted small">${esc(when(run.timestamp))}</div>
        <div class="mono small muted">${esc(run.run_id)}</div>
      </div>
      ${verdictChip(run.decision)}
      <dl class="h-stats">
        <div><dt>Must-haves met</dt><dd>${c.mustMet}/${c.mustTotal}</dd></div>
        <div><dt>Rules met</dt><dd>${c.met}/${c.total}</dd></div>
      </dl>
      <a class="button" href="#report/${encodeURIComponent(run.run_id)}" aria-label="Open report for ${esc(run.vendor)}, ${esc(when(run.timestamp))}">Open report</a>
    </li>`;
  }).join("");
  app.innerHTML = `
    <div class="stack">
      <header class="page-head">
        <h1>Run history</h1>
        <span class="chip chip-neutral">${INDEX.runs.length} ${INDEX.runs.length === 1 ? "run" : "runs"}</span>
      </header>
      <section class="card">
        ${rows ? `<ul class="history">${rows}</ul>` : `<p class="muted">No runs yet.</p>`}
      </section>
    </div>`;
}

// ---------- Compare: the latest run per vendor, same rulebook ----------

function renderCompare() {
  const latest = {};
  for (const run of INDEX.runs) if (!latest[run.vendor_folder]) latest[run.vendor_folder] = run;  // runs are newest first
  const vendors = [...INDEX.vendors].sort((a, b) => (a.role === "practice") - (b.role === "practice"));
  const head = vendors.map((v) => `<th scope="col">${esc(v.name)}${v.role === "practice" ? `<br><span class="tag">Practice</span>` : ""}</th>`).join("");
  const rows = INDEX.rules.map((rule) => `
    <tr><th scope="row">${esc(ruleName(rule.id))}<br>${typeTag(rule.must_have)}</th>
    ${vendors.map((v) => {
      const cell = latest[v.folder]?.rules[rule.id];
      return cell ? `<td>${statusChip(cell)}</td>` : `<td class="muted">—</td>`;
    }).join("")}</tr>`).join("");
  const outcome = vendors.map((v) => {
    const run = latest[v.folder];
    if (!run) return `<td class="muted">Not run yet</td>`;
    return `<td>${verdictChip(run.decision)}</td>`;
  }).join("");
  app.innerHTML = `
    <div class="stack">
      <header class="page-head">
        <h1>Competition</h1>
        <p class="sub">The latest run for each vendor against the same buyer rulebook. monday.com is the practice vendor for tuning the keyword baseline and is never scored.</p>
      </header>
      <section class="card"><div class="scroll"><table class="compare">
        <thead><tr><th scope="col">Rule</th>${head}</tr></thead>
        <tbody>${rows}<tr class="outcome"><th scope="row">Result</th>${outcome}</tr></tbody>
      </table></div></section>
    </div>`;
}

// ---------- About Vettro (placeholder) ----------

function renderAbout() {
  app.innerHTML = `
    <div class="stack about">
      <header class="page-head">
        <h1>About Vettro</h1>
      </header>
      <section class="card" aria-labelledby="h-pitch">
        <span class="label">The pitch</span>
        <h2 id="h-pitch" class="sr-only">Elevator pitch</h2>
        <p class="pull">Software buyers increasingly have an AI agent screen vendors without your sales team ever knowing about it, and our Friction Report shows you whether your public website gives that agent enough proof to shortlist you, and how you rank against your competition, with practical ideas to improve. With Vettro, ensure your product is the obvious choice to an agentic buyer.</p>
      </section>
      <section class="card" aria-labelledby="h-team">
        <h2 id="h-team">Who built it</h2>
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
  for (const tab of ["report", "evidence", "plan", "compare", "history", "about"]) {
    const el = document.getElementById(`tab-${tab}`);
    el.href = ["report", "evidence", "plan"].includes(tab) ? `#${tab}/${runPath}` : `#${tab}`;
    el.setAttribute("aria-current", tab === view ? "page" : "false");
  }
  homeLink.href = `#report/${runPath}`;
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
  const route = parseRoute(decodeURIComponent(location.hash), VIEWS);
  if (route.runId && INDEX.runs.some((r) => r.run_id === route.runId)) currentRunId = route.runId;
  setNav(route.view);
  if (currentRunId) getReport(currentRunId).then(updatePlanBadge).catch(() => {});
  if (route.view === "compare") return renderCompare();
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
  if (route.view === "evidence") renderEvidence(r);
  else if (route.view === "plan") renderPlan(r);
  else renderReport(r);
}

function updatePlanBadge(r) {
  const n = planModel(r, loadReviews()[r.run_id] || {}).order.length;
  document.getElementById("plan-count").textContent = n;
  document.getElementById("tab-plan").setAttribute("aria-label", `Plan, ${n} ${n === 1 ? "step" : "steps"}`);
}

async function init() {
  try {
    INDEX = await withLoader(getJSON("data/index.json"), "Loading runs");
  } catch (e) {
    app.innerHTML = `<p class="error">Could not load data/index.json. Run <code>python -m src.report</code>, then serve this folder: <code>python -m http.server 8000 -d dashboard</code>.</p>`;
    return;
  }
  currentRunId = INDEX.runs[0]?.run_id || null;  // newest first
  window.addEventListener("hashchange", () => { animateNow = true; render(); app.focus({ preventScroll: true }); window.scrollTo(0, 0); });
  render();
}

init();
