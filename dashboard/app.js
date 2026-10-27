// Reads saved runs from data/ and renders Vettro's buyer-side demo: Results, the Approval Memo and the
// Get Started checklist. No build step, no framework. Nothing the buyer enters is stored between visits.
// Display and verdict logic (rule names, status chips, ranking, summary, vendor questions) live in helpers.js.

const {
  GROUP_LABELS, GATE_ORDER, byGateOrder, pageName, siteName, ruleName, ruleStatus, verdictLabel, runCounts, parseRoute,
  stepDecision, planModel, ordinal, TIER_KEY, TIER_LEGEND, defaultChecklist, buyerRequirements, resultsModel, teamSummary, vendorQuestions, questionEmail,
} = window.Dash;

const REVIEW_KEY = "gtm-sandbox-reviews";  // v1 plan decisions; kept per the project rules, no longer written
// The first view is the default route. "sample" and "history" have no header link: one is reached from Home, the other from the run switcher.
const VIEWS = ["home", "get-started", "results", "methods", "sample", "history", "about"];
const PAGE_TITLES = { home: "Vettro", "get-started": "Get Started · Vettro", results: "Results · Vettro", methods: "Methods · Vettro",
  sample: "Sample Memo · Vettro", history: "Run History · Vettro", about: "About · Vettro" };
// The three plans on Home, in display order: change prices and wording here only. No card is highlighted.
const PLANS = [
  { name: "IT Service Firms", price: "$300", unit: "per month", button: "Start: $300/month",
    bestFor: "IT service firms and security consultants.",
    get: "A web app with client-branded reports. 25 vendor reviews included, then $8 each." },
  { name: "Regulated Firms", price: "$9K–$18K", unit: "per year", button: "Start: $9K–$18K/year",
    bestFor: "Regulated firms with 500 to 5,000 staff.",
    get: "An annual contract with 300 vendor reviews and ongoing monitoring. Jira or ServiceNow add-on." },
  { name: "Smaller IT Teams", price: "$2–$4", unit: "per agent per month", button: "Start: $2–$4/agent/month",
    bestFor: "Smaller IT teams.",
    get: "An Atlassian Marketplace app." },
];
const SAMPLE_PDF = "sample/vettro-sample-approval-memo-asana.pdf";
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
};
const icon = (name) => `<svg class="ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name]}</svg>`;
const STATUS_ICON = { met: "check", partial: "half", "not-met": "x", none: "dash", unchecked: "dash" };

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

// ---------- Results (buyer side): Verdict, Summary for your team, the ranking table, questions, the memo ----------
// The verdict rule is `verdict_rule` in config/buyer_manifest.yaml; resultsModel() in helpers.js applies it.
// The Approval Memo reuses the same verdict, summary and table builders, so the page and the memo can't drift apart.

const longWhen = (iso) => {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${date}, ${time}`;
};
const shortDate = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const listNames = (names) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
const rankLabel = (v) => `${v.tied ? "Tied " : ""}${ordinal(v.rank)}`;

// Session-only state: kept in these variables for this visit, never in localStorage or cookies.
let buyerSession = null;                  // from Get Started: { vendors: [4 raw inputs], checklist }
let summaryEdit = { key: null, text: null };  // the buyer's edited summary, while the vendors and requirements stay the same
let memoChoices = {};                     // vendor folder -> "full" | "summary" | "omit"
let copyTexts = {};                       // copy button key -> the plain text it copies

const runComplete = (run) => Object.values(run.rules || {}).every((x) => x.verdict !== null && x.verdict !== undefined);

// Every vendor's latest complete run (the practice vendor is left out). A run picked in the run switcher
// stands in for its own vendor's latest run.
async function loadResults() {
  const meta = Object.fromEntries((INDEX.vendors || []).map((v) => [v.folder, v]));
  const latest = {};
  for (const run of INDEX.runs) if (!latest[run.vendor_folder] && runComplete(run)) latest[run.vendor_folder] = run;
  const picked = INDEX.runs.find((x) => x.run_id === currentRunId);
  if (picked && runComplete(picked)) latest[picked.vendor_folder] = picked;
  const runs = Object.values(latest).filter((run) => meta[run.vendor_folder]?.role !== "practice");
  const loaded = await Promise.all(runs.map((run) => getReport(run.run_id)));
  const vendors = runs.map((run, i) => ({
    folder: run.vendor_folder, name: meta[run.vendor_folder]?.name || run.vendor, run_id: run.run_id,
    timestamp: run.timestamp, pages: meta[run.vendor_folder]?.pages || {}, report: loaded[i],
  }));
  return resultsModel(vendors, buyerRequirements(INDEX, buyerSession?.checklist), INDEX.verdict_rule);
}

// The vendors the Verdict names (the winner, everyone in a tie, the closest, or the one vendor checked).
const namedInVerdict = (model) => model.verdict.kind === "none" ? model.verdict.closest : model.verdict.vendors;

function verdictCopy(model) {
  const v = model.verdict;
  const n = model.requirements.filter((r) => r.tier === "must").length;
  const pref = model.requirements.filter((r) => r.tier === "nice").length;
  const names = (list) => listNames(list.map((x) => x.name));
  if (v.kind === "empty") return { head: "No Results Yet", line: "No vendor has a complete run yet." };
  if (v.kind === "single") {
    const x = v.vendors[0];
    return x.eligible
      ? { head: "Meets Every Required Item", line: `${x.name} meets all ${n} Required requirements.` }
      : { head: "More Information Needed", line: `${x.name} meets ${x.counts.must.met} of ${n} Required requirements.` };
  }
  if (v.kind === "winner") {
    const x = v.vendors[0];
    return { head: x.name, line: `The best fit for your requirements: it meets every Required requirement${pref ? `, plus ${x.counts.nice.met} of ${pref} Preferred` : ""}.` };
  }
  if (v.kind === "tie") return { head: "Tie", line: `${names(v.vendors)} each meet every Required requirement and are equal on the rest.` };
  return { head: "No Eligible Vendor", line: `No vendor meets every Required requirement. Closest: ${names(v.closest)}, with ${v.closest[0].counts.must.met} of ${n} met.` };
}

const summaryKey = (model) => JSON.stringify([model.vendors.map((v) => v.run_id), model.requirements.map((r) => [r.id, r.name, r.tier])]);
// The summary as the buyer left it: their edit while the inputs are unchanged, otherwise the generated text.
function currentSummary(model) {
  if (summaryEdit.key !== summaryKey(model)) summaryEdit = { key: summaryKey(model), text: null };
  return summaryEdit.text ?? teamSummary(model);
}

// Status chip for one cell. The buyer's own items have no run behind them yet: a neutral "TBD" chip.
function cellChip(cell) {
  if (cell.status.key === "unchecked") return chip("neutral", "dash", cell.status.label);
  return chip(cell.status.key, STATUS_ICON[cell.status.key], cell.status.label);
}

// A cited page by name, linked to the public page when the vendor's file records its URL.
function pageLink(v, source, { showUrl = false } = {}) {
  const url = v.pages[String(source || "").split("#")[0]];
  const name = esc(pageName(source));
  if (!url) return `<span class="src-link">${name}</span>`;
  return `<a class="src-link" href="${esc(url)}" target="_blank" rel="noopener">${name}${showUrl ? ` (${esc(siteName(url))})` : ""}<span class="sr-only"> (opens in a new tab)</span></a>`;
}
const quoteRow = (v, q, opts) => `
          <li class="${q.verified ? "ok" : "bad"}">
            <span class="q-icon" role="img" aria-label="${q.verified ? "Found on the cited page" : "Not found on the cited page"}">${icon(q.verified ? "check" : "x")}</span>
            <span class="q-text mono">“${esc(q.text)}”${q.verified ? "" : `<span class="q-why">Not found on the cited page.</span>`}</span>
            <span class="q-source">${pageLink(v, q.source, opts)}</span>
          </li>`;
const noProof = (cell) => cell.checked
  ? (cell.published === false ? "The vendor's public pages don't cover this." : "No quote was given.")
  : "Added after this run, so not checked yet.";

// The verdict box, shared by the Results page and the memo: headline, one line, and "based on public
// evidence" in small italics at its bottom-right corner.
function verdictBox(model, { animate = false, id = "h-verdict" } = {}) {
  const v = verdictCopy(model);
  return `
      <div class="dark-box verdict${animate ? " vt-reveal" : ""}" style="--i:0">
        <h2 id="${id}" class="headline" tabindex="-1">${esc(v.head)}</h2>
        <p class="lede">${esc(v.line)}</p>
        <p class="verdict-disclaimer">based on public evidence</p>
      </div>`;
}

// The ranking table: products across the top, requirements down the side, one rounded container per tier.
// Each data cell is a compact status chip only (a dash when there is no result); the proof is in Evidence.
// Grid with subgrid, exposed to screen readers as a table with row and column headers. Shared with the memo.
function rankingTable(model, { labelledBy = "h-ranking" } = {}) {
  const vs = model.vendors;
  const head = `
      <div class="rt-head" role="rowgroup">
        <div class="rt-row rt-headrow" role="row">
          <div class="rt-cell rt-first" role="columnheader">Requirement</div>
          ${vs.map((v) => `
          <div class="rt-cell rt-vendor" role="columnheader">
            <span class="rt-rank">${rankLabel(v)}</span>
            <span class="rt-vname">${esc(v.name)}</span>
            ${v.eligible ? `<span class="tag tag-accent">Eligible</span>` : `<span class="tag">Not Eligible</span>`}
          </div>`).join("")}
        </div>
      </div>`;
  const groups = model.tiers.map((t) => {
    const reqs = model.requirements.filter((r) => r.tier === t);
    const rows = reqs.map((req) => `
        <div class="rt-row rt-req" role="row">
          <div class="rt-cell rt-first" role="rowheader">
            <span class="rt-reqname">${esc(req.name)}</span>
            ${req.kind === "gate" ? "" : `<span class="tag">Your Requirement</span>`}
          </div>
          ${vs.map((v) => {
            const cell = v.cells[req.id];
            return `<div class="rt-cell rt-status" role="cell">${cell ? cellChip(cell) : `<span class="rt-empty" aria-label="No result">–</span>`}</div>`;
          }).join("")}
        </div>`).join("");
    return `
      <div class="rt-group rt-group-${t}" role="rowgroup">
        <div class="rt-row rt-tierrow" role="row">
          <div class="rt-cell rt-first" role="rowheader"><strong>${GROUP_LABELS[t]}:</strong> ${esc(TIER_LEGEND[t])}</div>
          ${vs.map((v) => `<div class="rt-cell rt-count" role="cell">${v.counts[t].met} of ${v.counts[t].total} met</div>`).join("")}
        </div>${rows}
      </div>`;
  }).join("");
  return `
    <div class="rt" role="table" aria-labelledby="${labelledBy}" style="--cols:${vs.length}">${head}${groups}
    </div>`;
}

function contextBlock(model, animate) {
  const newest = model.vendors.map((v) => v.timestamp).sort().pop();
  const n = model.vendors.length;
  return `
    <div class="context-block strip-inner${animate ? " vt-reveal" : ""}" style="--i:1">
      <span><strong>${n} ${n === 1 ? "Vendor" : "Vendors"} Checked</strong></span>
      ${newest ? `<span>Latest run ${esc(longWhen(newest))}</span>` : ""}
      <span class="sim"><span class="sim-dot" aria-hidden="true"></span>Simulated · Text Only</span>
    </div>`;
}

function verdictSection(model, animate) {
  const summary = currentSummary(model);
  copyTexts.summary = summary;
  return `
  <section class="panels verdict-wrap" id="sec-verdict" aria-labelledby="h-verdict">
    <div class="panel">
      <p class="label panel-label">Verdict</p>
      ${verdictBox(model, { animate })}
    </div>
    ${model.verdict.kind === "empty" ? "" : `
    <section class="summary-card" aria-labelledby="h-summary">
      <div class="summary-head">
        <h3 id="h-summary">Editable Summary for Your Team</h3>
        <div class="summary-actions">
          <button type="button" class="link-btn" data-act="reset-summary">Reset</button>
          <button type="button" data-copy="summary"><span class="copy-label">Copy</span><span class="sr-only"> the summary</span></button>
        </div>
      </div>
      <label class="sr-only" for="team-summary">Editable summary for your team</label>
      <textarea id="team-summary" class="summary-text" rows="4" aria-describedby="summary-help">${esc(summary)}</textarea>
      <p class="muted small" id="summary-help">Plain language for leadership and the teams who asked for the software. Edit it here; the Approval Memo uses your text.</p>
    </section>`}
  </section>`;
}

function rankingSection(model) {
  const rule = INDEX.verdict_rule;  // config/buyer_manifest.yaml
  return `
  <section class="ranking-section" id="sec-ranking" aria-labelledby="h-ranking">
    <div class="page-head">
      <h2 id="h-ranking">Ranking</h2>
      <p class="sub">A vendor is eligible only when it meets every ${GROUP_LABELS[TIER_KEY[rule.eligible_when_all_met]]} requirement. Eligible vendors rank by ${rule.rank_eligible_by.map((t) => GROUP_LABELS[TIER_KEY[t]]).join(", then ")} requirements met; ties share a rank. The quotes behind each result are in Evidence, below.</p>
    </div>
    <div class="rt-frame">
      <div class="rt-scroll">${rankingTable(model)}</div>
    </div>
  </section>`;
}

// ---------- Evidence: one accordion row per requirement, per vendor (styled after the v1 Evidence section) ----------

const decidingFlag = `<span class="tag tag-fail">${icon("flag")}Deciding Factor</span>`;
let evidenceVendor = null;  // the vendor tab shown, for this visit only

function quoteChip(v) {
  const quotes = Object.values(v.cells).flatMap((c) => c.quotes);
  const found = quotes.filter((q) => q.verified).length;
  const all = quotes.length > 0 && found === quotes.length;
  return chip(all ? "met" : "partial", all ? "check" : "half", `${found} of ${quotes.length} Quotes Verified`);
}

// The tier containers for one vendor. Interactive (Results): each row is a button with aria-expanded,
// collapsed except the first requirement not fully met. Static (memo): every row fully expanded.
function evidenceTiers(model, v, { interactive = true, idp = "ev" } = {}) {
  const firstGap = model.requirements.find((r) => !v.cells[r.id].met);
  return model.tiers.map((t) => {
    const reqs = model.requirements.filter((r) => r.tier === t);
    const met = reqs.filter((r) => v.cells[r.id].met).length;
    const items = reqs.map((req) => {
      const cell = v.cells[req.id];
      const deciding = t === "must" && !cell.met;
      const open = !interactive || req === firstGap;
      const bodyId = `${idp}-${req.id}`;
      const n = cell.quotes.length;
      const head = `
            <span class="status-dot dot-${cell.status.key}" aria-hidden="true">${icon(STATUS_ICON[cell.status.key] || "dash")}</span>
            <span class="ev-name">${esc(req.name)}</span>
            <span class="muted small">${n} ${n === 1 ? "quote" : "quotes"}</span>
            ${deciding ? decidingFlag : ""}
            <span class="push">${cellChip(cell)}</span>
            ${interactive ? `<span class="chev" aria-hidden="true"></span>` : ""}`;
      const body = `
          ${n ? `<ul class="quote-list">${cell.quotes.map((q) => quoteRow(v, q, { showUrl: !interactive })).join("")}</ul>` : `<p class="muted ev-none">${noProof(cell)}</p>`}
          ${cell.rule?.buyer_reason ? `<p class="buyer-note"><span class="label">Buyer's Note (Model Text)</span> ${esc(cell.rule.buyer_reason)}</p>` : ""}`;
      return interactive ? `
        <div class="ev-item${deciding ? " deciding" : ""}">
          <h4 class="ev-h"><button type="button" class="ev-toggle" aria-expanded="${open}" aria-controls="${bodyId}">${head}</button></h4>
          <div class="ev-body" id="${bodyId}"${open ? "" : " hidden"}>${body}</div>
        </div>` : `
        <div class="ev-item${deciding ? " deciding" : ""}">
          <h4 class="ev-h ev-static">${head}</h4>
          <div class="ev-body">${body}</div>
        </div>`;
    }).join("");
    return `
      <section class="group group-${t}" aria-labelledby="${idp}-g-${t}">
        <div class="group-head"><h3 id="${idp}-g-${t}">${GROUP_LABELS[t]}</h3><span class="group-count">${met} of ${reqs.length} met</span></div>
        <div class="ev-items">${items}</div>
      </section>`;
  }).join("");
}

function evidenceSection(model) {
  const vs = model.vendors;
  const active = vs.find((v) => v.folder === evidenceVendor) || vs[0];  // vendors are in rank order: the top-ranked first
  return `
  <section class="evidence-section" id="sec-evidence" aria-labelledby="h-evidence">
    <div class="page-head">
      <h2 id="h-evidence">Evidence</h2>
      <p class="sub">Every quote below was checked against the page it cites.</p>
      <span class="ev-chip">${quoteChip(active)}</span>
    </div>
    <div class="ev-tabs" role="tablist" aria-label="Vendors">${vs.map((v, i) => `
      <button type="button" role="tab" class="ev-tab" id="ev-tab-${i}" aria-selected="${v === active}" aria-controls="ev-panel-${i}" tabindex="${v === active ? 0 : -1}" data-i="${i}">${esc(v.name)}</button>`).join("")}
    </div>
    ${vs.map((v, i) => `
    <div class="ev-panel" role="tabpanel" id="ev-panel-${i}" aria-labelledby="ev-tab-${i}"${v === active ? "" : " hidden"}>
      <div class="group-stack">${evidenceTiers(model, v, { idp: `ev${i}` })}</div>
    </div>`).join("")}
  </section>`;
}

function wireEvidence(model) {
  const tabs = [...app.querySelectorAll(".ev-tab")];
  const show = (tab, focus) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
    });
    const v = model.vendors[tab.dataset.i];
    evidenceVendor = v.folder;
    app.querySelector(".ev-chip").innerHTML = quoteChip(v);
    if (focus) tab.focus();
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => show(tab));
    tab.addEventListener("keydown", (e) => {
      const go = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (go === undefined) return;
      e.preventDefault();
      show(tabs[(go + tabs.length) % tabs.length], true);
    });
  });
  app.querySelectorAll(".ev-toggle").forEach((btn) => btn.addEventListener("click", () => {
    const open = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(open));
    document.getElementById(btn.getAttribute("aria-controls")).hidden = !open;
  }));
}

function questionsSection(model) {
  const cards = model.vendors.map((v, i) => {
    const qs = vendorQuestions(model, v);
    const key = `email-${i}`;
    copyTexts[key] = questionEmail(v.name, qs);
    qs.forEach((q, j) => { copyTexts[`${key}-${j}`] = q.text; });
    const body = qs.length ? `
        <div class="email">
          <p class="email-subject"><span class="label">Subject</span>Questions from our review of ${esc(v.name)}</p>
          <p>Hello [Contact name], we are reviewing ${esc(v.name)} and have a few questions.</p>
          <ol class="email-questions">${qs.map((q, j) => `
            <li>
              <p><span class="email-about">${esc(q.name)}</span>${esc(q.text)}</p>
              <button type="button" class="link-btn copy-one" data-copy="${key}-${j}"><span class="copy-label">Copy</span><span class="sr-only"> question ${j + 1} for ${esc(v.name)}</span></button>
            </li>`).join("")}
          </ol>
          <p>Thank you for your help. We look forward to your reply.</p>
          <p>Best regards,<br>[Your name]</p>
        </div>` : `<p class="no-questions">${chip("met", "check", "No open questions")}</p>`;
    return `
      <article class="card q-card" aria-labelledby="q-h-${i}">
        <div class="q-head">
          <h3 id="q-h-${i}">${esc(v.name)}</h3>
          <span class="muted small">${qs.length} ${qs.length === 1 ? "question" : "questions"}</span>
          ${qs.length ? `<button type="button" class="q-copy-all" data-copy="${key}"><span class="copy-label">Copy Email</span><span class="sr-only"> for ${esc(v.name)}</span></button>` : ""}
        </div>${body}
      </article>`;
  }).join("");
  return `
  <section class="questions-section" id="sec-questions" aria-labelledby="h-questions">
    <div class="page-head">
      <h2 id="h-questions">Questions for the Vendor</h2>
      <p class="sub">One draft question for every requirement a vendor has not fully met, based on what its public pages did or did not show. Copy them into an email and edit as you like; Vettro never sends anything.</p>
    </div>
    <div class="q-cards">${cards}</div>
  </section>`;
}

const MEMO_CHOICES = [["full", "Full Details"], ["summary", "Summary"], ["omit", "Omit"]];
// A vendor's memo choice. The vendors the Verdict names can never be omitted.
function memoChoice(model, v) {
  const c = memoChoices[v.folder] || "full";
  return c === "omit" && namedInVerdict(model).includes(v) ? "full" : c;
}

function memoSection(model) {
  const named = namedInVerdict(model);
  const options = model.vendors.map((v, i) => {
    const locked = named.includes(v);
    const current = memoChoice(model, v);
    return `
        <div class="memo-opt" role="radiogroup" aria-labelledby="mo-${i}"${locked ? ` aria-describedby="mh-${i}"` : ""}>
          <span class="memo-opt-name" id="mo-${i}">${esc(v.name)}</span>
          <div class="seg">${MEMO_CHOICES.map(([value, label]) => {
            const off = locked && value === "omit";
            return `<label class="seg-item${off ? " is-off" : ""}"><input type="radio" name="memo-${i}" value="${value}" data-folder="${esc(v.folder)}"${current === value ? " checked" : ""}${off ? " disabled" : ""}><span>${label}</span></label>`;
          }).join("")}</div>
          ${locked ? `<p class="memo-hint" id="mh-${i}">Named in the Verdict, so it stays in the memo.</p>` : ""}
        </div>`;
  }).join("");
  return `
  <section class="memo-section" id="sec-memo" aria-labelledby="h-memo">
    <div class="page-head">
      <h2 id="h-memo">Approval Memo</h2>
      <p class="sub">The Verdict, your summary and the ranking table, then a section for each vendor at the level of detail you choose. Every vendor stays in the ranking table, and the choices never change who wins.</p>
    </div>
    <div class="memo-wrap">
      <fieldset class="card memo-options">
        <legend class="memo-legend">Memo Options</legend>
        <p class="muted small">Full Details: every quote and link, plus the vendor questions. Summary: results and tier counts. Omit: no section.</p>
        ${options}
      </fieldset>
      <div class="memo-export">
        <button type="button" class="primary" id="export-memo">Export Approval Memo</button>
        <p class="muted small">In the print dialog, choose Save as PDF.</p>
      </div>
    </div>
  </section>`;
}

// "On this page": a left pane on desktop, a compact row under the verdict on narrow screens.
const SECTIONS = [["sec-verdict", "Verdict"], ["sec-ranking", "Ranking"], ["sec-evidence", "Evidence"], ["sec-questions", "Questions"], ["sec-memo", "Approval Memo"]];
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
    const heading = target.querySelector("h1, h2");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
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

const live = document.getElementById("live");
function announce(message) {
  live.textContent = "";
  setTimeout(() => { live.textContent = message; }, 50);  // a fresh change so screen readers repeat it
}

// Copy to the clipboard only: nothing is sent anywhere. Falls back to a hidden text box where the clipboard API is blocked.
async function copyText(text, btn) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const box = Object.assign(document.createElement("textarea"), { value: text });
    box.setAttribute("readonly", "");
    box.style.cssText = "position:fixed;opacity:0;pointer-events:none";
    document.body.append(box);
    box.select();
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    box.remove();
  }
  announce(ok ? "Copied." : "Couldn't copy. Select the text and copy it instead.");
  const label = btn?.querySelector(".copy-label");
  if (label && ok) {
    const was = label.dataset.was || label.textContent;
    label.dataset.was = was;
    label.textContent = "Copied";
    setTimeout(() => { label.textContent = was; }, 1600);
  }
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

function renderResults(model) {
  const animate = animateNow;
  copyTexts = {};
  app.classList.toggle("animate", animate);
  const empty = model.verdict.kind === "empty";
  app.innerHTML = `
    <div class="overview${paneCollapsed() ? " pane-collapsed" : ""}">
      <aside class="side-pane">
        <div class="pane-top">
          ${paneToggle()}
          ${sectionIndex()}
        </div>
      </aside>
      <div class="report-top">
        <h1>Results</h1>
        ${contextBlock(model, animate)}
      </div>
      ${verdictSection(model, animate)}
      ${empty ? "" : rankingSection(model) + evidenceSection(model) + questionsSection(model) + memoSection(model)}
    </div>`;
  animateNow = false;
  wireSectionIndex();
  wirePaneToggle();
  wireResults(model);
}

function wireResults(model) {
  const box = document.getElementById("team-summary");
  if (box) {
    box.addEventListener("input", () => { summaryEdit = { key: summaryKey(model), text: box.value }; copyTexts.summary = box.value; });
    app.querySelector('[data-act="reset-summary"]').addEventListener("click", () => {
      summaryEdit = { key: summaryKey(model), text: null };
      box.value = copyTexts.summary = teamSummary(model);
      announce("Summary reset to the generated text.");
    });
  }
  app.querySelectorAll("button[data-copy]").forEach((btn) => btn.addEventListener("click", () => copyText(copyTexts[btn.dataset.copy] || "", btn)));
  app.querySelectorAll(".memo-opt input").forEach((input) => input.addEventListener("change", () => { memoChoices[input.dataset.folder] = input.value; }));
  document.getElementById("export-memo")?.addEventListener("click", () => printMemo(model));
  wireEvidence(model);
  wireScrollCue();
}

// The table scrolls inside its frame: an edge fade shows more columns to the right, a line marks the
// pinned requirement column once scrolled.
function wireScrollCue() {
  const frame = app.querySelector(".rt-frame");
  if (!frame) return;
  const box = frame.querySelector(".rt-scroll");
  const update = () => {
    frame.classList.toggle("more-right", box.scrollLeft + box.clientWidth < box.scrollWidth - 1);
    frame.classList.toggle("scrolled", box.scrollLeft > 0);
  };
  box.addEventListener("scroll", update, { passive: true });
  new ResizeObserver(update).observe(box);
  update();
}

// ---------- Approval Memo: assembled from the same builders, printed by the browser ----------

const isoDate = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function memoVendor(model, v, choice, i) {
  const counts = model.tiers.map((t) => `${GROUP_LABELS[t]} ${v.counts[t].met} of ${v.counts[t].total} met`).join(" · ");
  const head = `
      <h2>${rankLabel(v)} · ${esc(v.name)}</h2>
      <p class="memo-counts">${v.eligible ? "Eligible" : "Not eligible"} · ${counts}</p>`;
  if (choice === "summary") {
    return `
    <section class="memo-vendor memo-summary-only">${head}
      <ul class="memo-statuses">${model.requirements.map((req) => `<li><span>${esc(req.name)}</span>${cellChip(v.cells[req.id])}</li>`).join("")}</ul>
    </section>`;
  }
  const qs = vendorQuestions(model, v);
  // The same evidence as the Results page's Evidence section, every row expanded.
  return `
    <section class="memo-vendor memo-full">${head}
      <p class="memo-quotes">${quoteChip(v)}</p>
      <div class="group-stack">${evidenceTiers(model, v, { interactive: false, idp: `memo${i}` })}</div>
      <h3>Questions for the Vendor</h3>
      ${qs.length ? `<pre class="memo-email">${esc(questionEmail(v.name, qs))}</pre>` : `<p>No open questions.</p>`}
    </section>`;
}

function memoDocument(model, generated) {
  const newest = model.vendors.map((x) => x.timestamp).sort().pop();
  const sections = model.vendors.map((x, i) => [x, memoChoice(model, x), i]).filter(([, c]) => c !== "omit")
    .map(([x, c, i]) => memoVendor(model, x, c, i)).join("");
  return `
    <article class="pd memo">
      <header class="pd-head">
        <img class="pd-logo" src="brand/logo-light.svg" alt="Vettro" width="144">
        <h1>Approval Memo</h1>
        <p class="pd-meta">${model.vendors.length} ${model.vendors.length === 1 ? "vendor" : "vendors"} checked: ${esc(listNames(model.vendors.map((x) => x.name)))} · latest run ${esc(when(newest))}</p>
      </header>
      <section class="memo-sec memo-verdict">
        <p class="label">Verdict</p>
        ${verdictBox(model, { id: "memo-verdict" })}
      </section>
      <section class="memo-sec">
        <h2>Editable Summary for Your Team</h2>
        <p class="memo-summary">${esc(currentSummary(model))}</p>
      </section>
      <section class="memo-sec memo-ranking">
        <h2 id="memo-ranking">Ranking</h2>
        ${rankingTable(model, { labelledBy: "memo-ranking" })}
      </section>
      ${sections}
      <footer class="pd-foot">
        <p>Simulated buyer, text only, based on each vendor's public pages. Requirements added after a run show as TBD. A human reviewer makes the final call.</p>
        <p>Generated ${esc(generated.toLocaleDateString([], { dateStyle: "long" }))}.</p>
      </footer>
    </article>`;
}

async function printMemo(model) {
  const root = document.getElementById("print-root");
  const generated = new Date();
  root.innerHTML = memoDocument(model, generated);
  await Promise.all([document.fonts.ready, ...[...root.querySelectorAll("img")].map((img) => img.decode().catch(() => {}))]);
  const title = document.title;
  document.title = `Vettro Approval Memo, ${isoDate(generated)}`;
  document.body.classList.add("printing-memo");
  window.addEventListener("afterprint", () => {
    document.title = title;
    document.body.classList.remove("printing-memo");
    root.innerHTML = "";
  }, { once: true });
  window.print();
}

// review_log.json export from the v1 improvement plan. The step review UI is gone (see Vettro_v1_CMO/);
// the function and the localStorage key are kept, unwired, per the project rules.
function loadReviews() {
  try { return JSON.parse(localStorage.getItem(REVIEW_KEY)) || {}; } catch { return {}; }
}
function exportLog(r, mine = loadReviews()[r.run_id] || {}) {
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
        step_id: st.id, rule_id: g.rule_id, must_have: g.must_have, step_number: i + 1, part: st.part,
        original_step: st.text, final_step: e.edited_text || st.text, status: d.status, skip_reason: d.skip_reason,
        note: e.note || "", reviewed_at: e.reviewed_at || null,
      };
    })),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(log, null, 2)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "review_log.json" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


// ---------- Run history ----------

function renderHistory() {
  const rows = INDEX.runs.map((run) => {
    const c = runCounts(run);
    const viewing = run.run_id === currentRunId;
    return `
    <li class="h-row${viewing ? " viewing" : ""}">
      <div class="h-main">
        <div class="h-title"><strong>${esc(run.vendor)}</strong>${viewing ? `<span class="tag tag-accent">In Results</span>` : ""}</div>
        <div class="muted small">${esc(when(run.timestamp))}</div>
      </div>
      ${verdictChip(run.decision)}
      <dl class="h-stats">
        <div><dt>Required Met</dt><dd>${c.mustMet}/${c.mustTotal}</dd></div>
        <div><dt>Gates Met</dt><dd>${c.met}/${c.total}</dd></div>
      </dl>
      <a class="button" href="#results/${encodeURIComponent(run.run_id)}" aria-label="Use the ${esc(run.vendor)} run from ${esc(when(run.timestamp))} in Results">Open in Results</a>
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

// ---------- Home ----------

const getStartedButton = (label, secondary = false) =>
  `<a class="button${secondary ? " button-secondary" : ""}" href="#get-started">${esc(label)}</a>`;
const leadList = (items) => `<ul class="lead-list">${items.map(([lead, text]) => `<li><strong>${esc(lead)}</strong> ${esc(text)}</li>`).join("")}</ul>`;

function planCard(plan) {
  return `
      <article class="card plan-card">
        <h3>${esc(plan.name)}</h3>
        <p class="plan-price"><span class="plan-amount">${esc(plan.price)}</span> <span class="muted">${esc(plan.unit)}</span></p>
        <dl class="plan-rows">${[["Best For", plan.bestFor], ["What You Get", plan.get]].map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
        ${getStartedButton(plan.button)}
      </article>`;
}

const FAQ = [
  ["Does Vettro make the decision for us?", "No. Vettro shows whether each vendor has proven it meets your rules, based on the text of its public pages. A person on your team makes the final call."],
  ["What does it look at?", "Each vendor's public website only. A requirement counts as met when the proof is on a public page, in plain text."],
  ["Who writes the questions for the vendor?", "They are drafted from your requirements and from what each vendor's pages did or did not show. Edit them before you send anything; Vettro never sends email."],
  ["What if we disagree with a finding?", "Every result links to the quote behind it, so you can open the vendor's page and check it yourself."],
  ["Can I share the results with my team?", "Yes. Copy the plain-language summary into an email or a slide, or export the Approval Memo as a PDF."],
  ["Which should I choose?", "IT Service Firms is for consultants who review vendors for clients. Regulated Firms is an annual contract with ongoing monitoring. Smaller IT Teams is an Atlassian Marketplace app."],
];

function renderHome() {
  app.innerHTML = `
    <div class="page home">
      <section class="hero" aria-labelledby="h-home">
        <h1 id="h-home">Should we approve this vendor? Get the answer with receipts.</h1>
        <p class="hero-sub">Vettro checks each vendor's public pages against your rules and tells you whether the vendor has proven it meets them. Every answer comes with a quote and a link, so you can see what the vendor has shown and what it has not proven.</p>
        <div class="hero-actions">
          <a class="button" href="#methods">Our Methods</a>
          <a class="button button-secondary" href="#sample">Sample Memo</a>
        </div>
        <p class="hero-note">Every answer is tied to a quote and a link from the vendor's own public pages.</p>
      </section>

      <section class="page-sec" aria-labelledby="h-gap">
        <h2 id="h-gap">Vendor Claims Are Easy. Proof Is Harder.</h2>
        <p class="sub">A sales call can say yes to everything. A vendor's public pages are where it puts its commitments in writing.</p>
        <p>Before you approve a purchase, someone has to confirm where data is stored, which certifications the vendor holds, what it will cost and how the service is backed. That usually means hours in trust centers, pricing pages and help docs, then explaining the answer to people who never saw those pages.</p>
        <p>The gap between what a vendor says and what it has shown in public is what Vettro checks.</p>
      </section>

      <section class="page-sec" aria-labelledby="h-tells">
        <h2 id="h-tells">What You Get From Vettro</h2>
        <p class="sub">One Results page and an Approval Memo, built to be read in a few minutes and forwarded to the people who sign off.</p>
        <ul class="tile-grid">${[
          ["A clear verdict and ranking.", "Which vendor meets every Required item on your checklist, a tie, or none, with the closest named, and how up to four vendors compare."],
          ["Your checklist, not ours.", "Our standard requirements are always checked. Add your own in plain language and mark each Required or Preferred."],
          ["Receipts for every answer.", "Each result shows the quote behind it and links to the vendor's page, so anyone can check it."],
          ["Questions for each vendor.", "Where a vendor has not proven something, Vettro drafts a polite question you can copy into an email."],
          ["Explain your pick in plain language.", "Vettro equips you to explain your recommendation in plain language. Every result comes with a short summary you can share with leadership and the teams who asked for the software."],
          ["An Approval Memo.", "Export the verdict, the ranking and the vendor details you choose as a PDF."],
        ].map(([lead, text]) => `<li class="card tile"><strong>${esc(lead)}</strong> ${esc(text)}</li>`).join("")}</ul>
      </section>

      <section class="page-sec" aria-labelledby="h-how">
        <h2 id="h-how">How It Works</h2>
        <ol class="how-steps">${[
          ["Enter the vendors and your checklist.", "Up to four vendors. We combine our minimum standards with your requirements and preferences."],
          ["Vettro reads each vendor's public pages.", "A simulated buyer checks each requirement against what the vendor has published, in plain text."],
          ["You get the verdict, the receipts and the questions.", "Review the Results, copy the summary, and export an Approval Memo for the people who sign off."],
        ].map(([lead, text], i) => `<li class="card how-step"><span class="step-num" aria-hidden="true">${i + 1}</span><p><strong>${esc(lead)}</strong> ${esc(text)}</p></li>`).join("")}</ol>
      </section>

      <section class="page-sec" aria-labelledby="h-defend">
        <h2 id="h-defend">Findings You Can Defend in a Meeting</h2>
        <p class="sub">AI-generated analysis is easy to doubt. Vettro is designed so you don't have to take our word for it.</p>
        <ul class="tile-grid tile-grid-2">${[
          ["Every quote is checked.", "Each quote is matched against the page it cites, and anything that can't be found there is flagged."],
          ["The verdict follows written rules.", "Who is eligible and how vendors rank come from one rule your team can read and change, not from a model's opinion."],
          ["Interpretation is labeled.", "Where a model adds a note, Vettro marks it as model text and keeps it apart from the evidence."],
          ["A person makes the call.", "Results are marked as simulated and text-only, and a human reviewer makes the final decision."],
        ].map(([lead, text]) => `<li class="card tile"><strong>${esc(lead)}</strong> ${esc(text)}</li>`).join("")}</ul>
      </section>

      <section class="page-sec" aria-labelledby="h-plans">
        <h2 id="h-plans">Choose Your Plan</h2>
        <p class="sub">Pick the plan that fits how your team buys software.</p>
        <div class="plans">${PLANS.map(planCard).join("")}
        </div>
      </section>

      <section class="page-sec" aria-labelledby="h-faq">
        <h2 id="h-faq">FAQ</h2>
        <div class="card faq">${FAQ.map(([q, a]) => `
          <details class="faq-item">
            <summary><span>${esc(q)}</span>${icon("caret")}</summary>
            <p>${esc(a)}</p>
          </details>`).join("")}
        </div>
      </section>

      <section class="hero closing" aria-labelledby="h-close">
        <h2 id="h-close">See What Each Vendor Has Proven.</h2>
        <p class="hero-sub">Vendor claims are easy to make. With Vettro you can see which ones are backed by public proof, and what to ask about the rest.</p>
        <div class="hero-actions">
          ${getStartedButton("Get Started")}
        </div>
      </section>
    </div>`;
}

// ---------- Get Started: a front-end demo. Nothing is sent, checked or stored. ----------
// The vendors and the checklist live in `buyerSession` only (never localStorage or cookies),
// so a reload or a direct visit starts fresh.

const VENDOR_SLOTS = 4;
// Added rows are Required or Preferred; Industry-Specific items come only from the checkboxes.
const TIER_CHOICES = [["required", "Required"], ["preferred", "Preferred"]];
const LOCK_ICON = '<svg class="ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>';

const fieldTag = (required) => `<span class="field-tag${required ? " field-tag-required" : ""}">${required ? "Required" : "Optional"}</span>`;
const addedLimit = () => INDEX.added_requirement_limit || 10;

function session() {
  if (!buyerSession) buyerSession = { vendors: Array(VENDOR_SLOTS).fill(""), checklist: defaultChecklist(INDEX) };
  // A row can no longer be Industry-Specific (that tier is the checkboxes only): such a row moves to Preferred.
  buyerSession.checklist.items.forEach((x) => { if (x.tier !== "required") x.tier = "preferred"; });
  return buyerSession;
}

function renderGetStarted(sub) {
  if (sub === "running") return renderRunning();
  const s = session();
  const items = s.checklist.items;
  const limit = addedLimit();
  const vendorField = (i) => `
          <div class="gs-field">
            <div class="gs-label-row">
              <label for="gs-vendor-${i}" class="gs-field-label">Vendor<span class="sr-only"> ${i} of ${VENDOR_SLOTS}</span></label>
              ${fieldTag(i === 1)}
            </div>
            <input id="gs-vendor-${i}" class="gs-input" type="text" autocomplete="off" placeholder="Vendor name or https://vendor.com" value="${esc(s.vendors[i - 1] || "")}">
          </div>`;
  const tierSelect = (id, value, label) => `
              <select id="${id}" class="gs-select" aria-label="${esc(label)}">${TIER_CHOICES.map(([v, l]) => `<option value="${v}"${v === value ? " selected" : ""}>${l}</option>`).join("")}</select>`;
  const gates = byGateOrder(INDEX.rules, (r) => r.id).map((r) => `
              <li class="gs-locked">
                <span class="gs-lock">${LOCK_ICON}<span class="sr-only">Locked:</span></span>
                <span class="gs-req-name">${esc(ruleName(r.id))}</span>
                <span class="tag ${r.must_have ? "tag-must" : "tag-nice"}">${GROUP_LABELS[r.must_have ? "must" : "nice"]}</span>
              </li>`).join("");
  const rows = items.map((x, i) => `
              <li class="gs-req" data-i="${i}">
                <label class="sr-only" for="gs-req-${i}">Requirement ${i + 1}</label>
                <input id="gs-req-${i}" class="gs-input gs-req-text" type="text" value="${esc(x.text)}" maxlength="140">
                ${tierSelect(`gs-req-tier-${i}`, x.tier, `Tier for requirement ${i + 1}`)}
                <button type="button" class="link-btn" data-remove="${i}">Remove<span class="sr-only"> requirement ${i + 1}</span></button>
                ${x.seeded ? `<span class="tag gs-example">Example</span>` : ""}
              </li>`).join("");
  const industry = (INDEX.buyer_requirements || []).filter((x) => x.tier === "industry").map((x) => `
              <label class="gs-check"><input type="checkbox" data-industry="${esc(x.id)}"${s.checklist.industry[x.id] ? " checked" : ""}><span>${esc(x.name)}</span></label>`).join("");
  const full = items.length >= limit;
  app.innerHTML = `
    <div class="gs">
      <header class="gs-head">
        <h1>Check Vendors Against Your Checklist</h1>
        <p>Enter the vendors you're considering and the rules they have to meet. Vettro reads each vendor's public pages, checks them against the standard requirements and your own, and builds your Results: a verdict, a ranking with receipts, and questions for each vendor.</p>
      </header>
      <div class="gs-cols">
        <form class="gs-form" id="gs-form" novalidate>
          <section class="gs-card" aria-labelledby="gs-vendors-h">
            <h2 id="gs-vendors-h" class="gs-title">Vendors to Check</h2>
            <p class="gs-help">Add one vendor to check it on its own, or two to four to compare them. Use a name or a website.</p>
            <div class="gs-fields">${Array.from({ length: VENDOR_SLOTS }, (_, i) => vendorField(i + 1)).join("")}</div>
          </section>
          <section class="gs-card" aria-labelledby="gs-check-h">
            <h2 id="gs-check-h" class="gs-title">Your Checklist</h2>
            <p class="gs-help">The standard requirements are always checked. Add your own requirements in plain language and choose a tier for each.</p>
            <h3 class="gs-sub" id="gs-gates-h">Standard Requirements</h3>
            <ul class="gs-list" aria-labelledby="gs-gates-h">${gates}</ul>
            <h3 class="gs-sub" id="gs-reqs-h">Your Requirements</h3>
            <p class="gs-help gs-count" id="gs-req-count">${items.length} of ${limit} added. The examples are placeholders: edit or remove them.</p>
            ${items.length ? `<ul class="gs-list" aria-labelledby="gs-reqs-h">${rows}</ul>` : ""}
            <div class="gs-add">
              <label for="gs-new" class="gs-field-label">Add Another Requirement</label>
              <div class="gs-add-row">
                <input id="gs-new" class="gs-input" type="text" maxlength="140" placeholder="For example: must store data in the US" aria-describedby="gs-req-count"${full ? " disabled" : ""}>
                ${tierSelect("gs-new-tier", "required", "Tier for the new requirement")}
                <button type="button" id="gs-add" aria-describedby="gs-req-count"${full ? " disabled" : ""}>Add</button>
              </div>
              ${full ? `<p class="gs-help gs-limit">You've reached the limit of ${limit}. Remove one to add another.</p>` : ""}
            </div>
            <fieldset class="gs-industry">
              <legend class="gs-sub">Industry-Specific (Optional)</legend>
              <p class="gs-help">Switch on any that apply to your sector. These are placeholders.</p>
              ${industry}
            </fieldset>
          </section>
          <div class="gs-actions">
            <button type="submit" class="btn-dark" id="gs-run" disabled>Check My Vendors</button>
          </div>
        </form>
        <aside class="gs-side dark-card" aria-labelledby="gs-next-h">
          <h2 id="gs-next-h">What Happens Next</h2>
          <ol class="next-steps">${[
            ["We read each vendor's site.", "Only public, text-based pages are collected."],
            ["A simulated buyer checks your checklist.", "The standard requirements plus your own, the same for every vendor."],
            ["You get your Results.", "A verdict, a ranking with a quote and a link for every answer, and questions for each vendor."],
          ].map(([lead, text], i) => `<li><span class="step-num" aria-hidden="true">${i + 1}</span><p><strong>${esc(lead)}</strong> ${esc(text)}</p></li>`).join("")}</ol>
        </aside>
      </div>
    </div>`;
  wireGetStarted();
}

// The run button turns on once the first vendor has any text. No other checks, no requests.
function wireGetStarted() {
  const s = session();
  const form = document.getElementById("gs-form");
  const run = document.getElementById("gs-run");
  const first = document.getElementById("gs-vendor-1");
  const update = () => { run.disabled = !first.value.trim(); };
  const rerender = (focusId) => {
    const y = window.scrollY;
    renderGetStarted();
    window.scrollTo(0, y);
    document.getElementById(focusId)?.focus({ preventScroll: true });
  };
  form.addEventListener("input", (e) => {
    const t = e.target;
    const vendor = t.id.match(/^gs-vendor-(\d)$/);
    if (vendor) s.vendors[vendor[1] - 1] = t.value;
    const row = t.closest(".gs-req");
    if (row && t.classList.contains("gs-req-text")) Object.assign(s.checklist.items[row.dataset.i], { text: t.value, seeded: false });
    update();
  });
  form.addEventListener("change", (e) => {
    const t = e.target;
    const row = t.closest(".gs-req");
    if (row && t.tagName === "SELECT") s.checklist.items[row.dataset.i].tier = t.value;
    if (t.dataset.industry) s.checklist.industry[t.dataset.industry] = t.checked;
  });
  form.querySelectorAll("[data-remove]").forEach((btn) => btn.addEventListener("click", () => {
    const i = Number(btn.dataset.remove);
    const [gone] = s.checklist.items.splice(i, 1);
    announce(`Removed ${gone.text || "the requirement"}.`);
    rerender(s.checklist.items.length ? `gs-req-${Math.min(i, s.checklist.items.length - 1)}` : "gs-new");
  }));
  const input = document.getElementById("gs-new");
  const add = () => {
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    if (s.checklist.items.length >= addedLimit()) return;
    s.checklist.items.push({ text, tier: document.getElementById("gs-new-tier").value, seeded: false });
    announce(`Added ${text}.`);
    rerender(s.checklist.items.length >= addedLimit() ? `gs-req-${s.checklist.items.length - 1}` : "gs-new");
  };
  document.getElementById("gs-add").addEventListener("click", add);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!first.value.trim()) return;
    location.hash = "#get-started/running";
  });
  update();
}

// ---------- Get Started, screen 2: checking vendors. A still demo state: nothing advances on its own. ----------

// Switch to true to show the finished state: "View Results" becomes a teal link to Results.
const DEMO_REPORT_READY = false;
const SAMPLE_VENDORS = ["vendor-one.com", "vendor-two.com", "vendor-three.com"];

function renderRunning() {
  document.title = "Checking Vendors · Vettro";
  const entered = (buyerSession?.vendors || []).map((x) => x.trim()).filter(Boolean);
  const names = (entered.length ? entered : SAMPLE_VENDORS).map(siteName);
  const rows = names.map((name, i) => ({
    name,
    status: names.length > 1 && i === 0 ? ["met", "check", "Done"]
      : i === (names.length > 1 ? 1 : 0) ? ["partial", "half", "Checking Requirements"] : ["neutral", "clock", "Queued"],
  }));
  const total = rows.length;
  const done = rows.filter((r) => r.status[2] === "Done").length;
  const reqCount = buyerRequirements(INDEX, buyerSession?.checklist).length;
  const view = DEMO_REPORT_READY
    ? `<a class="button btn-ready" href="#results">View Results</a>`
    : `<button type="button" class="btn-wait" disabled>View Results</button>`;
  app.innerHTML = `
    <div class="gs">
      <header class="gs-head">
        <h1>Checking Your Vendors</h1>
        <p>Each vendor's site is read, then checked against your ${reqCount} requirements. Results open together when every vendor is done.</p>
      </header>
      <div class="gs-run">
        <section class="dark-card gs-progress" aria-labelledby="gs-prog-h">
          <div class="gs-prog-head">
            <h2 id="gs-prog-h">Progress</h2>
            <span class="gs-prog-count">${done} of ${total} vendors complete</span>
          </div>
          <div class="gs-prog-row">
            <div class="gs-bar" role="progressbar" aria-label="Vendors complete" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" aria-valuetext="${done} of ${total} vendors complete">
              <span class="gs-bar-fill" style="width: ${(done / total) * 100}%"></span>
            </div>
            <!-- The shared eye-scan loader (BRAND.md section 9): the animation and its reduced-motion pulse live inside the SVG file. -->
            <img class="gs-robot" src="brand/loader-eye-scan-dark.svg" alt="" width="46" height="59">
          </div>
        </section>
        <p class="gs-thanks">Our agents are hard at work. Thank you for your patience.</p>
      </div>
      <section class="gs-card" aria-labelledby="gs-sites-h">
        <h2 id="gs-sites-h" class="gs-title">Vendors in This Check</h2>
        <ul class="gs-sites">${rows.map((r) => `
          <li class="gs-site">
            <span class="gs-site-name">${esc(r.name)}</span>
            ${chip(r.status[0], r.status[1], r.status[2])}
          </li>`).join("")}
        </ul>
      </section>
      <div class="gs-actions gs-actions-end">${view}</div>
    </div>`;
}

// ---------- Sample: an Approval Memo for the current runs, as a PDF; reached only from Home ----------

function renderSample() {
  app.innerHTML = `
    <div class="page sample">
      <div class="page-title-row">
        <h1>Sample Approval Memo</h1>
        <a class="button button-secondary" href="${SAMPLE_PDF}" target="_blank" rel="noopener">Open the PDF</a>
      </div>
      <p class="sub">An Approval Memo for Asana with the default checklist, from a simulated, text-only run.</p>
      <object class="sample-pdf card" data="${SAMPLE_PDF}" type="application/pdf" aria-label="Sample Approval Memo for Asana (PDF)">
        <p>Your browser can't show the PDF here. <a href="${SAMPLE_PDF}" target="_blank" rel="noopener">Open the sample memo</a>.</p>
      </object>
    </div>`;
}


// ---------- Methods: the standard requirements and preferred features, and how they're judged; checked against config/buyer_manifest.yaml ----------

const GATE_COPY = {
  data_handling: {
    question: "Can a buyer tell what happens to their data?",
    looks: [
      "The regions or countries where customer data is stored, named in plain text on a public page.",
      "How customers export their data, and in which formats.",
      "How and when customer data is deleted, including on request and after cancellation.",
    ],
    short: "They document export and deletion but never say where the data lives. An agent can't assume a region, so the requirement stays unmet.",
  },
  security_cert: {
    question: "Is there independent proof that the vendor is secure?",
    looks: [
      "Each independent certification named in plain text, such as SOC 2 Type 2 or ISO 27001.",
      "Where buyers can get the audit report, such as a trust-center page or a request form.",
    ],
    short: "They say \"enterprise-grade security\" without naming a certification, or they name one but never say where a buyer can get the report.",
  },
  pricing: {
    question: "Can a buyer work out what it will cost?",
    looks: [
      "A published price per user or per seat, with the currency.",
      "Billing terms next to the price: monthly or annual, and any minimum commitment.",
      "Which plan fits a team of 50, including any seat limits or volume pricing.",
    ],
    short: "Pricing is \"contact sales\", or the plan details are published but a buyer can't tell what a team of 50 would pay.",
  },
  integration_docs: {
    question: "Can a technical buyer see how this fits their stack?",
    looks: ["Public documentation with specific, step-by-step instructions, or an API reference."],
    short: "Documentation sits behind a login, or it names an API without specific steps for using it.",
  },
  uptime: {
    question: "Will the product be available when the buyer needs it?",
    looks: [
      "A stated uptime percentage.",
      "Which plans the commitment covers.",
      "A service-level agreement (SLA) or a status page that backs it up.",
    ],
    short: "They state a percentage but don't say which plans it covers, or nothing backs it up with an SLA or a status page.",
  },
};

function gateCard(id) {
  const g = GATE_COPY[id];
  return `
        <article class="rule-card gate-card">
          <h4>${esc(ruleName(id))}</h4>
          <div><span class="label">The Question</span><p>${esc(g.question)}</p></div>
          <div><span class="label">What the Agent Looks For</span><ul class="gate-looks">${g.looks.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
          <div><span class="label">Where Vendors Fall Short</span><p>${esc(g.short)}</p></div>
        </article>`;
}

// Section titles and counts for the two engine tiers on Methods.
const METHODS_GROUPS = {
  must: { title: "Standard Requirements", unit: ["requirement", "requirements"] },
  nice: { title: "Preferred Features", unit: ["feature", "features"] },
};

function methodsGroup(kind, intro) {
  const ids = GATE_ORDER[kind];
  const g = METHODS_GROUPS[kind];
  return `
      <section class="page-sec" aria-labelledby="m-${kind}">
        <h2 id="m-${kind}">${g.title}</h2>
        <p class="sub">${esc(intro)}</p>
        <div class="group group-${kind} methods-group">
          <div class="group-head"><h3>${GROUP_LABELS[kind]}</h3><span class="group-count">${ids.length} ${g.unit[ids.length === 1 ? 0 : 1]}</span></div>
          <div class="methods-cards" style="--n:${ids.length}">${ids.map(gateCard).join("")}</div>
        </div>
      </section>`;
}

function renderMethods() {
  app.innerHTML = `
    <div class="page methods">
      <h1>Methods</h1>

      <section class="page-sec" aria-labelledby="m-how">
        <h2 id="m-how">Requirements and Preferences</h2>
        <p class="sub">Vettro checks five things every software buyer needs to know, plus the requirements and preferences you add, and asks one question of each: does the vendor's public website prove it?</p>
        <ul class="tile-grid tile-grid-2">${[
          ["The same standards for every vendor.", "That keeps results comparable between vendors and between runs."],
          ["Three standard requirements, two preferred features.", "A vendor is eligible only when it meets every Required item. Preferred features add detail and help rank vendors that qualify."],
          ["Proof must be on a public page.", "If the evidence isn't published where the agent can read it, it doesn't count, whatever the vendor says elsewhere."],
          ["Every finding quotes the vendor's own site.", "Each quote is checked against the page it cites, and the result shows whether it was found there."],
          ["Your requirements are checked alongside ours.", "Requirements and preferences you add on the Get Started page are checked alongside the standard requirements, as Required or Preferred. Industry-specific checks, such as HIPAA-compliant, are added with a checkbox."],
          ["A person makes the final call.", "Vettro shows what each vendor has and has not proven. A human reviewer makes the final decision."],
        ].map(([lead, text]) => `<li class="card tile"><strong>${esc(lead)}</strong> ${esc(text)}</li>`).join("")}</ul>
      </section>

      ${methodsGroup("must", "Every vendor is checked against these. Miss any one of them and the vendor isn't eligible.")}
      ${methodsGroup("nice", "These don't decide eligibility on their own. They show how much proof a vendor offers beyond the basics, and they separate vendors that meet every standard requirement.")}

      <section class="page-sec" aria-labelledby="m-ratings">
        <h2 id="m-ratings">What the Ratings Mean</h2>
        <p class="sub">Partial is not a pass. Each requirement has an evidence standard. A requirement is Met only when the buyer agent finds the whole standard and at least one supporting quote is found on the page it cites.</p>
        <div class="card"><div class="scroll"><table class="ratings">
          <thead><tr><th scope="col">Rating</th><th scope="col">What It Means</th><th scope="col">Effect</th></tr></thead>
          <tbody>
            <tr><th scope="row">${chip("met", "check", "Met")}</th><td>The whole evidence standard was found on a public page, backed by at least one quote found on that page.</td><td>Counts toward the verdict and the ranking.</td></tr>
            <tr><th scope="row">${chip("partial", "half", "Partial")}</th><td>Some of the evidence was found, and at least part of the standard is missing.</td><td>Does not count. Results draft a question for the vendor about what's missing.</td></tr>
            <tr><th scope="row">${chip("not-met", "x", "Not Met")}</th><td>The evidence wasn't found, or the quotes offered couldn't be found on the page they cite.</td><td>Does not count.</td></tr>
            <tr><th scope="row">${chip("neutral", "dash", "TBD")}</th><td>This vendor hasn't been checked yet, so it has no rating.</td><td>Does not count.</td></tr>
          </tbody>
        </table></div></div>
        <p>A vendor is eligible only when every Required item is Met. When one isn't, Results name what the vendor has not shown and draft a question to ask.</p>
      </section>

      <section class="page-sec" aria-labelledby="m-limits">
        <h2 id="m-limits">What Vettro Can and Can't Tell You</h2>
        ${leadList([
          ["It's a simulation.", "Results are marked simulated and text-only. They show whether the proof exists on a vendor's public pages, not whether the product works as described."],
          ["It reads public text.", "The agent works from the text of each vendor's public pages. A requirement counts only when the proof is written there in plain words."],
          ["Model notes are labeled.", "Each requirement may carry a short buyer's note written by a model. It sits apart from the quoted evidence and is marked as model text."],
          ["A person decides.", "The verdict is a starting point for your review. A human reviewer makes the final call."],
        ])}
      </section>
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
        <span class="label">The Pitch</span>
        <h2 id="h-pitch" class="sr-only">Elevator Pitch</h2>
        <p class="pull">IT buyers have to decide which software vendors to approve, and vendor claims are easy to make. Vettro checks each vendor's public pages against the buyer's own rules and shows whether the vendor has proven it meets them, with receipts: a quote and a link for every answer. Where a vendor hasn't proven something, Vettro drafts the question to ask, and every result comes with a plain-language summary for leadership.</p>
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
  document.getElementById("nav-results").href = `#results/${runPath}`;
  const active = view === "history" ? "results" : view;  // Run History belongs to Results
  document.querySelectorAll("#site-menu a[data-nav]").forEach((a) =>
    a.dataset.nav === active ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  document.title = PAGE_TITLES[view] || "Vettro";
  // The run picker belongs to Results and Run History only.
  document.querySelector(".runbar").hidden = !(view === "results" || view === "history");
  const run = INDEX.runs.find((x) => x.run_id === currentRunId);
  document.getElementById("switch-label").textContent = run ? `${run.vendor} · ${shortDate(run.timestamp)}` : "No runs yet";
}

// ---------- Header menus: run switcher and About and help ----------

function runMenuItems() {
  const recent = INDEX.runs.slice(0, RECENT_RUNS).map((run) => {
    const viewing = run.run_id === currentRunId;
    return `
    <li role="none"><a role="menuitem" href="#results/${encodeURIComponent(run.run_id)}"${viewing ? ' aria-current="true"' : ""}>
      <span class="menu-run"><strong>${esc(run.vendor)}</strong><span class="muted small">${esc(when(run.timestamp))}</span></span>
      <span class="menu-run-status">${viewing ? `<span class="tag tag-accent">In Results</span>` : ""}${verdictChip(run.decision)}</span>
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
  const seq = ++renderSeq;  // a newer render wins if the view changes while the results are loading
  // Friction Findings (#report) is now Results; its old sections (#plan, #compare, #evidence) all land there.
  const old = decodeURIComponent(location.hash).match(/^#(?:report|plan|compare|evidence)\b(?:\/([^/]*))?(?:\/(.*))?/);
  if (old) history.replaceState(null, "", `#results/${encodeURIComponent(old[1] || currentRunId || "")}${old[2] ? "/ranking" : ""}`);
  const route = parseRoute(decodeURIComponent(location.hash), VIEWS);
  if (route.runId && INDEX.runs.some((r) => r.run_id === route.runId)) currentRunId = route.runId;
  setNav(route.view);
  if (spy && route.view !== "results") { spy.disconnect(); spy = null; window.removeEventListener("scroll", spyAtBottom); }
  if (route.view === "history") return renderHistory();
  if (route.view === "about") return renderAbout();
  if (route.view === "home") return renderHome();
  if (route.view === "get-started") return renderGetStarted(route.runId);  // "#get-started/running" is the second screen
  if (route.view === "methods") return renderMethods();
  if (route.view === "sample") return renderSample();
  if (!INDEX.runs.length) {
    app.innerHTML = `<p class="muted">No runs yet. Run <code>python -m src.simulate &lt;vendor&gt;</code>, then <code>python -m src.report</code>.</p>`;
    return;
  }
  let model;
  try {
    model = await withLoader(loadResults(), "Loading the results");
  } catch (e) {
    if (seq === renderSeq) app.innerHTML = `<p class="error">Could not load the results: ${esc(e.message)}</p>`;
    return;
  }
  if (seq !== renderSeq) return;
  renderResults(model);
  // "#results/<run id>/ranking" (and old links to a rule's evidence) open at the ranking table.
  if (route.anchor) document.getElementById("sec-ranking")?.scrollIntoView({ block: "start" });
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
