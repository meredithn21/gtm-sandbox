// Reads saved runs from data/ and renders the Friction Report, a Vettro feature. No build step, no framework.
// Review decisions are kept in this browser (localStorage) and exported as review_log.json.
// Display helpers (rule names, status chips, the deciding rule) live in helpers.js.

const { ruleName, ruleStatus, decidingRule, verdictLabel, quoteCounts, decidingSentence, runCounts, sortFixes, parseRoute } = window.Dash;

const REVIEW_KEY = "gtm-sandbox-reviews";
const DRAFT = "Draft, needs marketer approval";  // the status value stored in run files and the export
const VIEWS = ["report", "evidence", "compare", "history", "about"];

let INDEX = null;
let currentRunId = null;
const reports = {};

const app = document.getElementById("app");
const homeLink = document.getElementById("home-link");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const when = (iso) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

function statusChip(rule) {
  const s = ruleStatus(rule);
  return `<span class="chip chip-${s.key}"><span class="chip-icon" aria-hidden="true">${s.icon}</span>${esc(s.label)}</span>`;
}
const typeTag = (mustHave) => `<span class="tag">${mustHave ? "Must-have" : "Nice-to-have"}</span>`;
const decidingFlag = `<span class="flag"><span aria-hidden="true">⚑</span> Deciding factor</span>`;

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
    <h1 id="h-hero" class="headline">${verdictLabel(v.decision)}</h1>
    <p class="lede">${esc(decidingSentence(r))}</p>
    <dl class="stats">
      <div><dt>Must-haves met</dt><dd>${v.must_have_coverage.met}/${v.must_have_coverage.total}</dd></div>
      <div><dt>Rules met</dt><dd>${v.rule_coverage.met}/${v.rule_coverage.total}</dd></div>
      <div><dt>Quotes verified</dt><dd>${q.verified}/${q.total}</dd></div>
    </dl>
    <p class="hero-note">Simulated buyer and seller, text only. ${source}${practice}</p>
  </section>`;
}

function ruleCards(r) {
  const deciding = decidingRule(r);
  const cards = r.rules.map((x) => {
    const isDeciding = deciding && deciding.rule_id === x.rule_id;
    return `
    <article class="rule-card${isDeciding ? " deciding" : ""}">
      <div class="rule-top">${typeTag(x.must_have)}${isDeciding ? decidingFlag : ""}</div>
      <h3>${esc(ruleName(x.rule_id))}</h3>
      ${statusChip(x)}
    </article>`;
  }).join("");
  return `
  <section class="card" aria-labelledby="h-rules">
    <h2 id="h-rules">How it did, rule by rule</h2>
    <p class="sub">A vendor passes only when it meets every must-have.</p>
    <div class="rule-grid">${cards}</div>
    <a class="text-link" href="#evidence/${encodeURIComponent(r.run_id)}">See the quotes behind each result →</a>
  </section>`;
}

function fixStatusChip(status) {
  const key = status === DRAFT ? "draft" : status.toLowerCase();
  const label = status === DRAFT ? "Draft · needs marketer approval" : status;
  return `<span class="chip chip-${esc(key)}">${esc(label)}</span>`;
}

function stepItem(step, n, s) {
  const text = s.edited_text || step.text;
  return `
      <li class="step" data-step="${esc(step.id)}">
        <span class="step-num" aria-hidden="true">${n}</span>
        <div class="step-body">
          <div class="step-head">
            ${step.part_name ? `<span class="label">Missing: ${esc(step.part_name)}</span>` : `<span class="label">Not quotable yet</span>`}
            ${fixStatusChip(s.status || DRAFT)}
          </div>
          <p class="fix-text">${esc(text)}</p>
          ${s.edited_text ? `<p class="muted small">Edited by reviewer. Original: ${esc(step.text)}</p>` : ""}
          <div class="edit-box" hidden>
            <label>Edited step<textarea rows="3">${esc(text)}</textarea></label>
          </div>
          <label class="note">Note (optional)<input type="text" value="${esc(s.note || "")}" placeholder="Why you approved, rejected or edited"></label>
          <div class="actions">
            <button type="button" data-act="approve">Approve</button>
            <button type="button" data-act="reject">Reject</button>
            <button type="button" data-act="edit">Edit</button>
          </div>
        </div>
      </li>`;
}

function whatToFix(r) {
  const saved = loadReviews()[r.run_id] || {};
  const row = (id) => r.rules.find((x) => x.rule_id === id);
  const gates = sortFixes(r.improvements);
  const blocks = gates.filter((g) => g.steps.length).map((g) => `
    <li class="fix gate">
      <div class="fix-head">
        <h3>${esc(ruleName(g.rule_id))}</h3>
        <span class="tag tag-strong">Must-have · fix first</span>
        <span class="muted small">${g.steps.length} ${g.steps.length === 1 ? "step" : "steps"}</span>
        ${statusChip(row(g.rule_id))}
      </div>
      <ol class="steps">${g.steps.map((st, i) => stepItem(st, i + 1, saved[st.id] || {})).join("")}</ol>
      <details class="why"><summary>Why the buyer flagged it</summary><p><span class="label">Buyer's note (model text)</span> ${esc(g.buyer_reason || "—")}</p></details>
    </li>`).join("");
  const done = gates.filter((g) => !g.steps.length).map((g) => {
    const x = row(g.rule_id);
    const note = g.verdict === null ? "No verdict: an agent error, so re-run this gate" : "No steps needed";
    return `<li><span>${esc(ruleName(g.rule_id))} <span class="muted small">· Must-have</span></span><span class="done-note">${statusChip(x)}<span class="muted small">${note}</span></span></li>`;
  }).join("");
  const nice = r.rules.filter((x) => !x.must_have).map((x) =>
    `<li><span>${esc(ruleName(x.rule_id))} <span class="muted small">· Nice-to-have</span></span><span class="done-note">${statusChip(x)}<span class="muted small">Status only</span></span></li>`).join("");
  return `
  <section class="card" aria-labelledby="h-fix">
    <h2 id="h-fix">What to fix</h2>
    <p class="sub">For each must-have gate that isn't met: one step per missing part of the evidence standard, up to three. Steps are fixed text from the rulebook, so no model writes them. Each waits for a marketer's decision.</p>
    ${blocks ? `<ul class="fixes">${blocks}</ul>` : `<p class="muted">Nothing to fix: every must-have gate was met.</p>`}
    ${done || nice ? `<ul class="plain gate-list">${done}${nice}</ul>` : ""}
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

function wireReview(r) {
  const all = loadReviews();
  const mine = all[r.run_id] || (all[r.run_id] = {});
  app.querySelectorAll(".step").forEach((card) => {
    const id = card.dataset.step;
    const box = card.querySelector(".edit-box");
    card.querySelectorAll("button[data-act]").forEach((btn) => btn.addEventListener("click", () => {
      const act = btn.dataset.act;
      const note = card.querySelector(".note input").value.trim();
      if (act === "edit" && box.hidden) {
        box.hidden = false;
        btn.textContent = "Save edit";
        box.querySelector("textarea").focus();
        return;
      }
      const entry = { ...(mine[id] || {}), note, reviewed_at: new Date().toISOString() };
      if (act === "approve") entry.status = "Approved";
      if (act === "reject") entry.status = "Rejected";
      if (act === "edit") { entry.status = "Edited"; entry.edited_text = box.querySelector("textarea").value.trim(); }
      mine[id] = entry;
      const ok = saveReviews(all);
      render().then(() => {
        document.getElementById("save-note").textContent = ok
          ? "Saved in this browser. Export to keep a record."
          : "This browser won't save decisions. Export before leaving the page.";
      });
    }));
  });
  document.getElementById("export").addEventListener("click", () => exportLog(r, mine));
}

function exportLog(r, mine) {
  const log = {
    run_id: r.run_id,
    vendor: r.vendor,
    exported_at: new Date().toISOString(),
    decisions: r.improvements.flatMap((g) => g.steps.map((st, i) => ({
      step_id: st.id,
      rule_id: g.rule_id,
      must_have: g.must_have,
      step_number: i + 1,
      part: st.part,
      original_step: st.text,
      final_step: mine[st.id]?.edited_text || st.text,
      status: mine[st.id]?.status || DRAFT,
      note: mine[st.id]?.note || "",
      reviewed_at: mine[st.id]?.reviewed_at || null,
    }))),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(log, null, 2)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "review_log.json" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderReport(r) {
  app.innerHTML = `
    <div class="stack">
      ${hero(r)}
      ${ruleCards(r)}
      ${whatToFix(r)}
      <div class="row-2">${density(r)}${runDetails(r)}</div>
      ${exportBar()}
    </div>`;
  wireReview(r);
}

// ---------- Evidence ----------

function quoteItems(rule) {
  if (!rule.quotes.length) {
    return `<p class="muted">${rule.published === false ? "The seller said this is not published on the vendor's pages." : "No quotes were given."}</p>`;
  }
  return `<ul class="quote-list">${rule.quotes.map((q) => `
    <li class="${q.verified ? "ok" : "bad"}">
      <span class="q-icon" aria-label="${q.verified ? "Verified on the cited page" : "Not verified"}">${q.verified ? "✓" : "✕"}</span>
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
        <span class="status-dot dot-${s.key}" aria-hidden="true">${s.icon}</span>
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
        <span class="chip ${allOk ? "chip-met" : "chip-partial"}"><span class="chip-icon" aria-hidden="true">${allOk ? "✓" : "!"}</span>${q.verified} of ${q.total} quotes verified</span>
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
    const passes = run.decision === "shortlisted";
    return `
    <li class="h-row${viewing ? " viewing" : ""}">
      <div class="h-main">
        <div class="h-title"><strong>${esc(run.vendor)}</strong>${viewing ? `<span class="tag tag-accent">Viewing now</span>` : ""}</div>
        <div class="muted small">${esc(when(run.timestamp))}</div>
        <div class="mono small muted">${esc(run.run_id)}</div>
      </div>
      <span class="chip ${passes ? "chip-met" : "chip-not-met"}"><span class="chip-icon" aria-hidden="true">${passes ? "✓" : "✕"}</span>${verdictLabel(run.decision)}</span>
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
  const head = vendors.map((v) => `<th scope="col">${esc(v.name)}${v.role === "practice" ? `<br><span class="tag tag-warn">Practice</span>` : ""}</th>`).join("");
  const rows = INDEX.rules.map((rule) => `
    <tr><th scope="row">${esc(ruleName(rule.id))}<br>${typeTag(rule.must_have)}</th>
    ${vendors.map((v) => {
      const cell = latest[v.folder]?.rules[rule.id];
      return cell ? `<td>${statusChip(cell)}</td>` : `<td class="muted">—</td>`;
    }).join("")}</tr>`).join("");
  const outcome = vendors.map((v) => {
    const run = latest[v.folder];
    if (!run) return `<td class="muted">Not run yet</td>`;
    const passes = run.decision === "shortlisted";
    return `<td><span class="chip ${passes ? "chip-met" : "chip-not-met"}"><span class="chip-icon" aria-hidden="true">${passes ? "✓" : "✕"}</span>${verdictLabel(run.decision)}</span></td>`;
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
  for (const tab of ["report", "evidence", "compare", "history", "about"]) {
    const el = document.getElementById(`tab-${tab}`);
    el.href = tab === "report" || tab === "evidence" ? `#${tab}/${runPath}` : `#${tab}`;
    el.setAttribute("aria-current", tab === view ? "page" : "false");
  }
  homeLink.href = `#report/${runPath}`;
}

let renderSeq = 0;

async function render() {
  const seq = ++renderSeq;  // a newer render wins if the view changes while a report is loading
  const route = parseRoute(decodeURIComponent(location.hash), VIEWS);
  if (route.runId && INDEX.runs.some((r) => r.run_id === route.runId)) currentRunId = route.runId;
  setNav(route.view);
  if (route.view === "compare") return renderCompare();
  if (route.view === "history") return renderHistory();
  if (route.view === "about") return renderAbout();
  if (!currentRunId) {
    app.innerHTML = `<p class="muted">No runs yet. Run <code>python -m src.simulate &lt;vendor&gt;</code>, then <code>python -m src.report</code>.</p>`;
    return;
  }
  let r;
  try {
    r = await getReport(currentRunId);
  } catch (e) {
    if (seq === renderSeq) app.innerHTML = `<p class="error">Could not load this run: ${esc(e.message)}</p>`;
    return;
  }
  if (seq !== renderSeq) return;
  if (route.view === "evidence") renderEvidence(r); else renderReport(r);
}

async function init() {
  try {
    INDEX = await getJSON("data/index.json");
  } catch (e) {
    app.innerHTML = `<p class="error">Could not load data/index.json. Run <code>python -m src.report</code>, then serve this folder: <code>python -m http.server 8000 -d dashboard</code>.</p>`;
    return;
  }
  currentRunId = INDEX.runs[0]?.run_id || null;  // newest first
  window.addEventListener("hashchange", () => { render(); app.focus({ preventScroll: true }); window.scrollTo(0, 0); });
  render();
}

init();
