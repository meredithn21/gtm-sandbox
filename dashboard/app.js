// Reads saved runs from data/ and renders the Friction Report. No build step, no framework.
// Review decisions are kept in this browser (localStorage) and exported as review_log.json.

const LABEL = "Simulated buyer and seller, text only. Synthetic data marked.";
const REVIEW_KEY = "gtm-sandbox-reviews";
const DRAFT = "Draft, needs marketer approval";

let INDEX = null;
const reports = {};

const app = document.getElementById("app");
const select = document.getElementById("run-select");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pct = (c) => (c.share === null ? "—" : `${Math.round(c.share * 100)}%`);
const when = (iso) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const verdictTag = (v) => `<span class="tag v-${esc(v || "error")}">${esc(v || "no verdict")}</span>`;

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

// ---------- Run report: the eight panels ----------

function banner(r) {
  const tags = [
    r.synthetic ? `<span class="tag warn">Synthetic data</span>` : `<span class="tag">Real public pages</span>`,
    r.role === "practice" ? `<span class="tag warn">Practice vendor: not a scored test</span>` : "",
  ].join(" ");
  return `
  <section class="panel banner" aria-labelledby="h-banner">
    <p class="fixed-label">${LABEL}</p>
    <h2 id="h-banner">${esc(r.vendor)}</h2>
    <p class="muted">Run ${esc(when(r.timestamp))} · Seller ${esc(r.models.seller)} (${esc(r.providers.seller)}) · Buyer ${esc(r.models.buyer)} (${esc(r.providers.buyer)})</p>
    <p>${tags}</p>
  </section>`;
}

function verdict(r) {
  const v = r.verdict;
  const gaveUp = v.gave_up_round
    ? `Buyer gave up at round ${v.gave_up_round} (${esc(r.rules.find((x) => x.round === v.gave_up_round)?.rule_id)})`
    : "Every must-have met";
  const bar = (label, c) => `
    <div class="cov">
      <div class="cov-head"><span>${label}</span><span>${c.met}/${c.total} met · ${pct(c)}</span></div>
      <div class="cov-bar" role="img" aria-label="${label}: ${c.met} of ${c.total} met"><span style="width:${c.share === null ? 0 : c.share * 100}%"></span></div>
    </div>`;
  return `
  <section class="panel" aria-labelledby="h-verdict">
    <h2 id="h-verdict">Verdict</h2>
    <p class="decision ${v.decision}">${v.decision === "shortlisted" ? "Shortlisted" : "Rejected"}</p>
    <p>${gaveUp}${v.complete ? "" : " · <strong>Run incomplete: an agent reply was missing</strong>"}</p>
    ${bar("Must-haves", v.must_have_coverage)}
    ${bar("Nice-to-haves", v.nice_to_have_coverage)}
    ${bar("All rules", v.rule_coverage)}
  </section>`;
}

function quoteList(quotes) {
  if (!quotes.length) return `<span class="muted">No quotes</span>`;
  return `<ul class="quotes">${quotes.map((q) => `
    <li class="${q.verified ? "ok" : "bad"}">
      <span class="mark" aria-label="${q.verified ? "verified" : "not verified"}">${q.verified ? "✓" : "✗"}</span>
      “${esc(q.text)}” <span class="muted">${esc(q.source)}${q.verified ? "" : ` · ${esc(q.reason)}`}</span>
    </li>`).join("")}</ul>`;
}

function ruleTable(r) {
  const rows = r.rules.map((x) => `
    <tr>
      <td>${x.round}</td>
      <td><strong>${esc(x.rule_id)}</strong><br><span class="muted">${esc(x.question)}</span></td>
      <td>${x.must_have ? "Must-have" : "Nice-to-have"}</td>
      <td>${verdictTag(x.verdict)}<br>${x.met ? `<span class="met">Met</span>` : `<span class="unmet">Not met</span>`}</td>
      <td>${quoteList(x.quotes)}</td>
    </tr>`).join("");
  return `
  <section class="panel wide" aria-labelledby="h-rules">
    <h2 id="h-rules">Rule table</h2>
    <p class="muted">A rule is met only if the buyer passed it and the quote checker verified at least one quote on the cited page.</p>
    <div class="scroll"><table>
      <thead><tr><th>Round</th><th>Rule</th><th>Type</th><th>Verdict</th><th>Quotes (checked against the page)</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </section>`;
}

function disqualifications(r) {
  const items = r.disqualifications.map((x) => `
    <li><strong>Round ${x.round}: ${esc(x.rule_id)}</strong> ${verdictTag(x.verdict)}
      <p>${esc(x.buyer_reason || x.error || "")}</p></li>`).join("");
  return `
  <section class="panel" aria-labelledby="h-dq">
    <h2 id="h-dq">Disqualification log</h2>
    ${items ? `<ul class="plain">${items}</ul>` : `<p class="muted">No must-have failed.</p>`}
  </section>`;
}

function density(r) {
  const d = r.density;
  const body = d.defined
    ? `<p class="big">${esc(d.value)}</p><p class="muted">${esc(d.definition)}</p>
       ${d.low_specificity_sentences.length ? `<ul class="plain">${d.low_specificity_sentences.map((s) => `<li><mark>${esc(s)}</mark></li>`).join("")}</ul>` : ""}`
    : `<p class="muted">Not defined yet. Interviewer 2 sets the definition; it will be a heuristic we define, not a validated measure.</p>`;
  return `<section class="panel" aria-labelledby="h-density"><h2 id="h-density">Information density</h2>${body}</section>`;
}

function contentBrief(r) {
  const saved = (loadReviews()[r.run_id]) || {};
  const cards = r.fixes.map((f) => {
    const s = saved[f.id] || {};
    const status = s.status || DRAFT;
    const text = s.edited_fix || f.fix;
    return `
    <li class="fix" data-fix="${esc(f.id)}">
      <div class="fix-head">
        <strong>${esc(f.rule_id)}</strong>
        ${f.must_have ? `<span class="tag">Must-have</span>` : `<span class="tag soft">Nice-to-have</span>`}
        <span class="status s-${esc(status.split(",")[0].toLowerCase())}">${esc(status)}</span>
      </div>
      <p class="fix-text">${esc(text)}</p>
      ${s.edited_fix ? `<p class="muted small">Edited by reviewer. Original: ${esc(f.fix)}</p>` : ""}
      <details><summary>Why the buyer flagged it (model text, for context only)</summary><p>${esc(f.buyer_reason || "—")}</p></details>
      <div class="edit-box" hidden>
        <label>Edited fix<textarea rows="3">${esc(text)}</textarea></label>
      </div>
      <label class="note">Note (optional)<input type="text" value="${esc(s.note || "")}" placeholder="Why you approved, rejected or edited"></label>
      <div class="actions">
        <button type="button" data-act="approve">Approve</button>
        <button type="button" data-act="reject">Reject</button>
        <button type="button" data-act="edit">Edit</button>
      </div>
    </li>`;
  }).join("");
  return `
  <section class="panel wide" aria-labelledby="h-brief">
    <h2 id="h-brief">Content brief</h2>
    <p class="muted">One recommended fix per unmet rule, written from a fixed template and the rule's evidence standard, so no model invents advice. Each starts as a draft until a marketer decides.</p>
    ${cards ? `<ul class="fixes">${cards}</ul>` : `<p class="muted">No fixes: every rule was met.</p>`}
    <div class="export-row">
      <button type="button" id="export">Export review_log.json</button>
      <span class="muted small" id="save-note">Decisions are saved in this browser only. Export them to keep a record.</span>
    </div>
  </section>`;
}

function transcript(r) {
  const rounds = r.rules.map((x) => `
    <details>
      <summary>Round ${x.round}: ${esc(x.rule_id)} ${verdictTag(x.verdict)}</summary>
      <dl>
        <dt>Buyer asked</dt><dd>${esc(x.question)}</dd>
        <dt>Seller answered</dt><dd>${x.published === false ? "<em>Not published.</em> " : ""}${esc(x.answer || x.error || "")}</dd>
        <dt>Seller's quotes</dt><dd>${quoteList(x.quotes)}</dd>
        <dt>Buyer's judgment</dt><dd>${verdictTag(x.verdict)} ${esc(x.buyer_reason || "")}</dd>
        ${x.follow_up ? `<dt>Buyer's follow-up</dt><dd>${esc(x.follow_up)}</dd>` : ""}
        <dt>Passages the seller saw</dt><dd class="muted">${esc(x.passages.join(", "))}</dd>
      </dl>
    </details>`).join("");
  return `<section class="panel wide" aria-labelledby="h-transcript"><h2 id="h-transcript">Transcript</h2>${rounds}</section>`;
}

function runDetails(r) {
  const d = r.run_details;
  return `
  <section class="panel wide" aria-labelledby="h-details">
    <h2 id="h-details">Run details</h2>
    <dl class="grid">
      <dt>Seller</dt><dd>${esc(r.models.seller)} via ${esc(r.providers.seller)}</dd>
      <dt>Buyer</dt><dd>${esc(r.models.buyer)} via ${esc(r.providers.buyer)}</dd>
      <dt>Temperature</dt><dd>${esc(r.settings.temperature)} ${d.temperature_applied ? "" : "(set, but the CLIs don't apply it)"}</dd>
      <dt>Passages per question</dt><dd>${esc(r.settings.top_k ?? "—")}</dd>
      <dt>Model calls</dt><dd>${d.calls}</dd>
      <dt>Tokens</dt><dd>${d.input_tokens.toLocaleString()} in · ${d.output_tokens.toLocaleString()} out</dd>
      <dt>Time</dt><dd>${d.wall_seconds} s</dd>
      <dt>Cost</dt><dd>${d.list_cost_usd === null ? "—" : `$${d.list_cost_usd}`} <span class="muted small">${esc(d.cost_note)}</span></dd>
      <dt>Human review items</dt><dd>${r.review_burden.total} (${r.review_burden.fixes} fixes, ${r.review_burden.unverified_replies} replies with unverified quotes)</dd>
      <dt>Run id</dt><dd class="small">${esc(r.run_id)}</dd>
    </dl>
  </section>`;
}

function wireReview(r) {
  const all = loadReviews();
  const mine = all[r.run_id] || (all[r.run_id] = {});
  app.querySelectorAll(".fix").forEach((card) => {
    const id = card.dataset.fix;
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
      if (act === "edit") { entry.status = "Edited"; entry.edited_fix = box.querySelector("textarea").value.trim(); }
      mine[id] = entry;
      const ok = saveReviews(all);
      document.getElementById("save-note").textContent = ok
        ? "Saved in this browser. Export to keep a record."
        : "This browser won't save decisions. Export before leaving the page.";
      render();
    }));
  });
  document.getElementById("export").addEventListener("click", () => exportLog(r, mine));
}

function exportLog(r, mine) {
  const log = {
    run_id: r.run_id,
    vendor: r.vendor,
    exported_at: new Date().toISOString(),
    decisions: r.fixes.map((f) => ({
      fix_id: f.id,
      rule_id: f.rule_id,
      must_have: f.must_have,
      original_fix: f.fix,
      final_fix: mine[f.id]?.edited_fix || f.fix,
      status: mine[f.id]?.status || DRAFT,
      note: mine[f.id]?.note || "",
      reviewed_at: mine[f.id]?.reviewed_at || null,
    })),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(log, null, 2)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "review_log.json" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function renderReport(runId) {
  const r = await getReport(runId);
  app.innerHTML = `<div class="panels">${banner(r)}${verdict(r)}${disqualifications(r)}${density(r)}${ruleTable(r)}${contentBrief(r)}${transcript(r)}${runDetails(r)}</div>`;
  wireReview(r);
}

// ---------- Compare: the latest run per vendor, same rulebook ----------

function renderCompare() {
  const latest = {};
  for (const run of INDEX.runs) if (!latest[run.vendor_folder]) latest[run.vendor_folder] = run;  // runs are newest first
  const vendors = [...INDEX.vendors].sort((a, b) => (a.role === "practice") - (b.role === "practice"));
  const head = vendors.map((v) => `<th scope="col">${esc(v.name)}${v.role === "practice" ? `<br><span class="tag warn">practice</span>` : ""}</th>`).join("");
  const rows = INDEX.rules.map((rule) => `
    <tr><th scope="row">${esc(rule.id)}<br><span class="muted small">${rule.must_have ? "Must-have" : "Nice-to-have"}</span></th>
    ${vendors.map((v) => {
      const run = latest[v.folder];
      if (!run) return `<td class="muted">—</td>`;
      const cell = run.rules[rule.id];
      return cell ? `<td>${verdictTag(cell.verdict)}<br>${cell.met ? `<span class="met">Met</span>` : `<span class="unmet">Not met</span>`}</td>` : `<td class="muted">—</td>`;
    }).join("")}</tr>`).join("");
  const outcome = vendors.map((v) => {
    const run = latest[v.folder];
    return run
      ? `<td><span class="decision-sm ${run.decision}">${run.decision}</span>${run.gave_up_round ? `<br><span class="muted small">gave up at round ${run.gave_up_round}</span>` : ""}</td>`
      : `<td class="muted">Not run yet</td>`;
  }).join("");
  app.innerHTML = `
  <div class="panels">
    <section class="panel banner"><p class="fixed-label">${LABEL}</p>
      <h2>Compare vendors</h2>
      <p class="muted">Latest run for each vendor against the same buyer rulebook. monday.com is the practice vendor for tuning the keyword baseline and is never scored.</p></section>
    <section class="panel wide"><div class="scroll"><table class="compare">
      <thead><tr><th scope="col">Rule</th>${head}</tr></thead>
      <tbody>${rows}<tr class="outcome"><th scope="row">Outcome</th>${outcome}</tr></tbody>
    </table></div></section>
  </div>`;
}

// ---------- Routing ----------

function render() {
  const compare = location.hash === "#compare";
  document.getElementById("tab-report").setAttribute("aria-current", compare ? "false" : "page");
  document.getElementById("tab-compare").setAttribute("aria-current", compare ? "page" : "false");
  select.parentElement.hidden = compare;
  if (compare) return renderCompare();
  if (!INDEX.runs.length) { app.innerHTML = `<p class="muted">No runs yet. Run <code>python -m src.simulate &lt;vendor&gt;</code>, then <code>python -m src.report</code>.</p>`; return; }
  return renderReport(select.value).catch((e) => { app.innerHTML = `<p class="error">Could not load this run: ${esc(e.message)}</p>`; });
}

async function init() {
  try {
    INDEX = await getJSON("data/index.json");
  } catch (e) {
    app.innerHTML = `<p class="error">Could not load data/index.json. Run <code>python -m src.report</code>, then serve this folder: <code>python -m http.server 8000 -d dashboard</code>.</p>`;
    return;
  }
  select.innerHTML = INDEX.runs.map((r) =>
    `<option value="${esc(r.run_id)}">${esc(r.vendor)} · ${esc(when(r.timestamp))} · ${esc(r.decision)}</option>`).join("");
  select.addEventListener("change", () => { if (location.hash !== "#report") location.hash = "#report"; else render(); });
  window.addEventListener("hashchange", render);
  render();
}

init();
