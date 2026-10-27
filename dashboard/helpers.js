// Pure display helpers for the dashboard: no DOM, no fetching. Loaded before app.js in the
// browser and tested from tests/test_dashboard_helpers.py. They only read fields the report
// files already contain; nothing here scores or verifies anything.

(function (root) {
  // Title Case for labels (BRAND.md): major words capitalized, short articles, conjunctions and
  // prepositions lowercase unless first or last, both parts of hyphenated words, AI/PDF/ID kept.
  const SMALL_WORDS = new Set(["a", "an", "the", "and", "or", "but", "nor", "of", "in", "on", "to", "by", "for", "at", "as", "vs"]);
  const KEEP_CAPS = new Set(["AI", "PDF", "ID", "URL"]);
  function titleCase(text) {
    const words = String(text || "").split(/(\s+)/);
    const total = words.filter((w) => w.trim()).length;
    let n = -1;
    return words.map((word) => {
      if (!word.trim()) return word;
      n += 1;
      const parts = word.split("-");
      return parts.map((part, j) => {
        const [, pre, core, post] = part.match(/^([^A-Za-z0-9]*)([A-Za-z0-9'’]*)(.*)$/s);
        if (!core) return part;
        if (KEEP_CAPS.has(core.toUpperCase())) return pre + core.toUpperCase() + post;
        const first = n === 0 && j === 0;
        const last = n === total - 1 && j === parts.length - 1;
        if (SMALL_WORDS.has(core.toLowerCase()) && !first && !last) return pre + core.toLowerCase() + post;
        return pre + core.charAt(0).toUpperCase() + core.slice(1) + post;
      }).join("-");
    }).join("");
  }

  // The two gate groups: their labels and the one fixed order every list, table and PDF uses.
  // Group membership still comes from each rule's must_have flag; this only names and orders them.
  const GROUP_LABELS = { must: "Required", nice: "Preferred", industry: "Industry-Specific" };
  const GATE_ORDER = {
    must: ["data_handling", "security_cert", "pricing"],
    nice: ["integration_docs", "uptime"],
  };
  const GATE_SEQUENCE = [...GATE_ORDER.must, ...GATE_ORDER.nice];

  // Items in the canonical gate order; ids not in it follow, in their original order.
  function byGateOrder(items, idOf = (x) => x.rule_id) {
    const pos = (x) => { const i = GATE_SEQUENCE.indexOf(idOf(x)); return i === -1 ? GATE_SEQUENCE.length : i; };
    return items.map((x, i) => [x, i]).sort((a, b) => (pos(a[0]) - pos(b[0])) || (a[1] - b[1])).map(([x]) => x);
  }

  // "data_handling" -> "Data Handling"
  function ruleName(id) {
    return titleCase(String(id || "").replace(/_/g, " "));
  }

  // A site as people say it: "https://www.asana.com/" -> "asana.com" (protocol, "www." and trailing slashes removed)
  function siteName(url) {
    return String(url || "").trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "");
  }

  // A cited page shown as a name, never a file path: "pages/trust_center.md#3" -> "Trust Center page"
  function pageName(source) {
    const base = String(source || "").split("#")[0].split("/").pop().replace(/\.[a-z]+$/i, "");
    return base ? `${titleCase(base.replace(/[_-]+/g, " "))} page` : "Vendor page";
  }

  // Status chip for one rule row. Every status pairs an icon with text.
  function ruleStatus(rule) {
    if (rule.verdict === null || rule.verdict === undefined) return { key: "none", icon: "–", label: "No Verdict" };
    if (rule.met) return { key: "met", icon: "✓", label: "Met" };
    if (rule.verdict === "partial") return { key: "partial", icon: "!", label: "Partial" };
    return { key: "not-met", icon: "✕", label: "Not Met" };
  }

  // The required gate that decided a rejection: the first one not met, in rulebook order.
  function decidingRule(report) {
    if (report.verdict.decision !== "rejected") return null;
    return report.rules.find((r) => r.must_have && !r.met) || null;
  }

  function verdictLabel(decision) {
    return decision === "shortlisted" ? "Passes" : "Does Not Pass";
  }

  // The large word in the Overview's verdict box (chips elsewhere keep verdictLabel).
  function verdictWord(decision) {
    return decision === "shortlisted" ? "Passes" : "Not Met";
  }

  function quoteCounts(rules) {
    let verified = 0, total = 0;
    for (const r of rules) for (const q of r.quotes || []) { total += 1; if (q.verified) verified += 1; }
    return { verified, total };
  }

  // One plain sentence on what decided the result. The reason is the buyer's own text.
  function decidingSentence(report) {
    if (!report.verdict.complete) {
      return "The run is incomplete: an agent reply was missing, so the vendor can't pass.";
    }
    const rule = decidingRule(report);
    if (!rule) return "The buyer found every required gate met, each backed by a quote verified on the vendor's page.";
    const name = ruleName(rule.rule_id).toLowerCase();
    const why = rule.verdict === "pass"
      ? "the buyer accepted it, but none of the seller's quotes could be found on the cited page."
      : (rule.buyer_reason || rule.error || "no reason was recorded.");
    return `The buyer rejected this vendor on ${name}, a required gate: ${why}`;
  }

  // Required gates met and rules met for a run listed in index.json.
  function runCounts(indexRun) {
    const rules = Object.values(indexRun.rules || {});
    const must = rules.filter((r) => r.must_have);
    return {
      mustMet: must.filter((r) => r.met).length, mustTotal: must.length,
      met: rules.filter((r) => r.met).length, total: rules.length,
    };
  }

  // Required gates first, each group in the canonical gate order.
  function sortFixes(fixes) {
    return byGateOrder(fixes).map((f, i) => [f, i])
      .sort((a, b) => (b[0].must_have - a[0].must_have) || (a[1] - b[1]))
      .map(([f]) => f);
  }

  // "#evidence/<run id>/<rule id>" -> { view: "evidence", runId: "<run id>", anchor: "<rule id>" }
  function parseRoute(hash, views) {
    const [view, runId, anchor] = String(hash || "").replace(/^#/, "").split("/");
    const known = views.includes(view);
    return { view: known ? view : views[0], runId: (known && runId) || null, anchor: (known && anchor) || null };
  }

  // Rules split into the report's two group containers (Required, Preferred), each in the canonical
  // gate order. The deciding rule is flagged, never moved.
  function ruleGroups(report) {
    const deciding = decidingRule(report);
    const must = byGateOrder(report.rules.filter((r) => r.must_have));
    const nice = byGateOrder(report.rules.filter((r) => !r.must_have));
    return {
      must, nice,
      mustMet: must.filter((r) => r.met).length,
      niceMet: nice.filter((r) => r.met).length,
      deciding: deciding ? deciding.rule_id : null,
    };
  }

  // The verdict panel's chip and one sentence; the sentence never repeats the chip's words.
  function verdictSummary(report) {
    if (!report.verdict.complete) {
      return { chip: { key: "not-met", label: "Run Incomplete" }, sentence: decidingSentence(report) };
    }
    const rule = decidingRule(report);
    if (!rule) return { chip: { key: "met", label: "Every Required Gate Met" }, sentence: "Each required gate is backed by a verified quote." };
    return { chip: { key: "not-met", label: "Failed a Required Gate" }, sentence: `Deciding rule: ${ruleName(rule.rule_id)}.` };
  }

  // 1 -> "1st", 2 -> "2nd", 11 -> "11th", 23 -> "23rd"
  function ordinal(n) {
    const tens = n % 100;
    const suffix = tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
    return `${n}${suffix}`;
  }

  // Rank vendors on the Competition data: each vendor's latest run, leaving out the practice vendor
  // and incomplete runs. Passes first, then more required gates met, then more rules met. Ties share a rank.
  function rankVendors(index) {
    const practice = new Set((index.vendors || []).filter((v) => v.role === "practice").map((v) => v.folder));
    const latest = {};
    for (const run of index.runs || []) if (!latest[run.vendor_folder]) latest[run.vendor_folder] = run;  // runs are newest first
    const entries = Object.values(latest)
      .filter((run) => !practice.has(run.vendor_folder))
      .filter((run) => Object.values(run.rules || {}).every((r) => r.verdict !== null && r.verdict !== undefined))
      .map((run) => {
        const c = runCounts(run);
        return { vendor: run.vendor, folder: run.vendor_folder, run_id: run.run_id,
                 passes: run.decision === "shortlisted", mustMet: c.mustMet, met: c.met };
      });
    const key = (e) => [e.passes ? 1 : 0, e.mustMet, e.met];
    const better = (a, b) => { const ka = key(a), kb = key(b); for (let i = 0; i < 3; i++) if (ka[i] !== kb[i]) return kb[i] - ka[i]; return 0; };
    entries.sort(better);
    entries.forEach((e, i) => {
      e.rank = i && better(entries[i - 1], e) === 0 ? entries[i - 1].rank : i + 1;
    });
    entries.forEach((e) => { e.tied = entries.filter((x) => x.rank === e.rank).length > 1; });
    return { ranked: entries.length >= 2, total: entries.length, entries };
  }

  // Competition table order: ranked vendors by rank, then vendors with no qualifying run (not run yet,
  // or an incomplete latest run) in list order, then the practice vendor. Rank is shown only once ranked.
  function standings(index) {
    const rank = rankVendors(index);
    const latest = {};
    for (const run of index.runs || []) if (!latest[run.vendor_folder]) latest[run.vendor_folder] = run;
    const byFolder = Object.fromEntries(rank.entries.map((e) => [e.folder, e]));
    const vendors = index.vendors || [];
    const row = (v) => {
      const e = byFolder[v.folder];
      return { folder: v.folder, name: v.name, role: v.role, run: latest[v.folder] || null,
               rank: rank.ranked && e ? e.rank : null, tied: Boolean(rank.ranked && e && e.tied) };
    };
    const ranked = rank.entries.map((e) => vendors.find((v) => v.folder === e.folder)).filter(Boolean).map(row);
    const rest = vendors.filter((v) => v.role !== "practice" && !byFolder[v.folder]).map(row);
    const practice = vendors.filter((v) => v.role === "practice").map(row);
    return [...ranked, ...rest, ...practice];
  }

  // ---------- Improvement plan ----------
  // `reviews` is one run's saved decisions: { <step id>: {status, skip_reason, note, edited_text, reviewed_at}, _meta }.

  const SKIP_REASONS = {
    already_published: "Already on Our Site",
    not_priority: "Not a Priority Now",
    cannot_change: "Can't Change This",
  };

  // A step's decision. Anything else, including the old Approved / Rejected / Edited, is "To review".
  function stepDecision(entry) {
    const e = entry || {};
    if (e.status === "In plan") return { status: "In plan", skip_reason: null };
    if (e.status === "Skipped" && SKIP_REASONS[e.skip_reason]) return { status: "Skipped", skip_reason: e.skip_reason };
    return { status: "To review", skip_reason: null };
  }

  // Gates that have steps, in the canonical gate order.
  function planGates(report) {
    return sortFixes(report.improvements || []).filter((g) => g.steps.length);
  }

  function reviewProgress(report, reviews) {
    const saved = reviews || {};
    const gates = planGates(report).map((g) => ({
      rule_id: g.rule_id,
      decided: g.steps.filter((s) => stepDecision(saved[s.id]).status !== "To review").length,
      total: g.steps.length,
    }));
    return {
      decided: gates.reduce((n, g) => n + g.decided, 0),
      total: gates.reduce((n, g) => n + g.total, 0),
      gates,
    };
  }

  function runComplete(report) {
    return Boolean(report.verdict && report.verdict.complete) &&
      (report.rules || []).every((r) => r.verdict !== null && r.verdict !== undefined);
  }

  function canGeneratePlan(report, reviews) {
    if (!runComplete(report)) return { ok: false, reason: "This run is incomplete. Re-run it before making a plan." };
    const p = reviewProgress(report, reviews);
    if (!p.total && !planModel(report, reviews).inPlan.length) return { ok: false, reason: "Nothing to plan: every required gate was met." };
    const left = p.total - p.decided;
    if (left) return { ok: false, reason: `${left} ${left === 1 ? "step still needs" : "steps still need"} a decision.` };
    return { ok: true, reason: null };
  }

  // A gate with no steps can be added to the plan whole; its decision is saved under this key.
  const gateKey = (ruleId) => `gate:${ruleId}`;

  // The plan document's content, in order: gates in the plan (in the canonical gate order), then skipped steps.
  // A gate with steps lists its added steps (kind "steps"); a gate added whole is one line (kind "line").
  function planModel(report, reviews) {
    const saved = reviews || {};
    const inPlan = [], skipped = [];
    for (const g of planGates(report)) {
      const steps = [];
      g.steps.forEach((s, i) => {
        const e = saved[s.id] || {};
        const d = stepDecision(e);
        const item = {
          step_id: s.id, step_number: i + 1, part: s.part, part_name: s.part_name,
          text: e.edited_text || s.text, edited: Boolean(e.edited_text), note: e.note || "",
        };
        if (d.status === "In plan") steps.push(item);
        if (d.status === "Skipped") {
          skipped.push({ ...item, rule_id: g.rule_id, skip_reason: d.skip_reason, reason_label: SKIP_REASONS[d.skip_reason] });
        }
      });
      if (steps.length) {
        inPlan.push({ rule_id: g.rule_id, kind: "steps", must_have: g.must_have, buyer_reason: g.buyer_reason,
          steps: steps.map((s, i) => ({ ...s, number: i + 1 })) });
      }
    }
    const withSteps = new Set(planGates(report).map((g) => g.rule_id));
    for (const r of report.rules || []) {
      if (!withSteps.has(r.rule_id) && stepDecision(saved[gateKey(r.rule_id)]).status === "In plan") {
        inPlan.push({ rule_id: r.rule_id, kind: "line", must_have: r.must_have, steps: [] });
      }
    }
    const ordered = byGateOrder(inPlan);
    return { inPlan: ordered, skipped, order: ordered.flatMap((g) => g.steps.map((s) => s.step_id)) };
  }


  // ---------- Buyer-side Results (class demo) ----------
  // The buyer's checklist is the five gates plus the requirements they add. Tiers in the rulebook
  // config (required, preferred, industry) map onto the group keys above (must, nice, industry).

  const TIER_KEY = { required: "must", preferred: "nice", industry: "industry" };
  const TIER_ORDER = ["must", "nice", "industry"];
  const TIER_LEGEND = {
    must: "must be met",
    nice: "counts toward the ranking",
    industry: "rules for your sector, counted after Preferred",
  };

  // Plain wording for the summary ("has not shown ...") and the vendor questions ("Could you tell us ...").
  // Part ids come from config/buyer_manifest.yaml; keep them in step.
  const PART_PLAIN = {
    regions: "where it stores customer data",
    export: "how customers can export their data",
    deletion: "how customer data is deleted",
    named_cert: "an independent security certification",
    report_access: "where to get its security audit report",
    unit_price: "a price per user",
    billing_terms: "its billing terms",
    team_fit: "which plan fits a team our size",
  };
  const PART_ASK = {
    regions: "where customer data is stored",
    export: "how customers export their data",
    deletion: "how and when customer data is deleted",
    named_cert: "which independent security certifications you hold",
    report_access: "where buyers can get your audit reports",
    unit_price: "your price per user or seat",
    billing_terms: "your billing terms",
    team_fit: "which plan fits a team of 50",
  };
  const GATE_PARTS = {
    data_handling: ["regions", "export", "deletion"],
    security_cert: ["named_cert", "report_access"],
    pricing: ["unit_price", "billing_terms", "team_fit"],
  };
  const GATE_PLAIN = {
    data_handling: "how it handles customer data",
    security_cert: "independent proof of its security practices",
    pricing: "clear pricing for a team our size",
    integration_docs: "public guides for connecting it to our other tools",
    uptime: "how reliably the service stays available",
  };
  const GATE_ASK = {
    integration_docs: "where we can find public documentation for connecting your product to our other tools, such as setup steps or an API reference",
    uptime: "what uptime you commit to, which plans that covers, and where your SLA or status page is published",
  };

  // The checklist a buyer starts from: the seeded Preferred items (editable, removable) and the
  // Industry-Specific switches, all off. Every seeded item is a placeholder in the config.
  function defaultChecklist(index) {
    const seeded = (index.buyer_requirements || []);
    return {
      items: seeded.filter((x) => x.tier !== "industry").map((x) => ({ id: x.id, text: x.name, tier: x.tier, seeded: true })),
      industry: Object.fromEntries(seeded.filter((x) => x.tier === "industry").map((x) => [x.id, false])),
    };
  }

  // Every requirement on the Results page, in tier order: the five gates (their tier from must_have,
  // in GATE_ORDER), then the buyer's items, then the Industry-Specific items switched on.
  function buyerRequirements(index, checklist) {
    const seeded = Object.fromEntries((index.buyer_requirements || []).map((x) => [x.id, x]));
    const gates = byGateOrder(index.rules || [], (r) => r.id).map((r) => ({
      id: r.id, name: ruleName(r.id), tier: r.must_have ? "must" : "nice", kind: "gate",
    }));
    const list = checklist || defaultChecklist(index);
    const added = (list.items || []).filter((x) => String(x.text || "").trim()).map((x, i) => {
      const base = seeded[x.id];
      // A seeded item keeps its config wording only while its text is unchanged.
      const same = base && base.name === x.text;
      return {
        // Added rows are Required or Preferred only; anything else (an old Industry-Specific row) counts as Preferred.
        id: x.id || `buyer_${i + 1}`, name: String(x.text).trim(), tier: x.tier === "required" ? "must" : "nice", kind: "buyer",
        plain: same ? base.plain : null, question: same ? base.question : null,
      };
    });
    const industry = Object.entries(list.industry || {}).filter(([, on]) => on)
      .map(([id]) => seeded[id]).filter(Boolean)
      .map((x) => ({ id: x.id, name: x.name, tier: "industry", kind: "buyer", plain: x.plain, question: x.question }));
    const all = [...gates, ...added, ...industry];
    return TIER_ORDER.flatMap((t) => all.filter((r) => r.tier === t));
  }

  // One vendor's result for one requirement. Gates come from the run; the buyer's own items have
  // no run behind them yet, so they are "Not Checked Yet", never guessed.
  function requirementCell(req, report) {
    if (req.kind !== "gate") return { status: { key: "unchecked", label: "Not Checked Yet" }, met: false, checked: false, quotes: [], missing: [], present: [] };
    const rule = (report.rules || []).find((r) => r.rule_id === req.id);
    if (!rule) return { status: { key: "unchecked", label: "Not Checked Yet" }, met: false, checked: false, quotes: [], missing: [], present: [] };
    const gate = (report.improvements || []).find((g) => g.rule_id === req.id);
    const parts = GATE_PARTS[req.id] || [];
    const missing = rule.met ? [] : (gate && gate.missing_parts && gate.missing_parts.length ? gate.missing_parts : parts);
    return {
      status: ruleStatus(rule), met: Boolean(rule.met), checked: true, rule,
      quotes: rule.quotes || [], published: rule.published, missing,
      present: rule.met ? parts : parts.filter((p) => !missing.includes(p)),
    };
  }

  // Rank and judge the vendors with the verdict rule from the config. `vendors` is
  // [{ folder, name, report, pages }] with one complete run each.
  function resultsModel(vendors, requirements, rule) {
    const tiers = TIER_ORDER.filter((t) => requirements.some((r) => r.tier === t));
    const cfg = rule || { eligible_when_all_met: "required", rank_eligible_by: ["preferred", "industry"], rank_others_by: ["required", "preferred", "industry"] };
    const eligibleTier = TIER_KEY[cfg.eligible_when_all_met] || "must";
    const rows = vendors.map((v) => {
      const cells = Object.fromEntries(requirements.map((req) => [req.id, requirementCell(req, v.report)]));
      const counts = Object.fromEntries(TIER_ORDER.map((t) => {
        const reqs = requirements.filter((r) => r.tier === t);
        return [t, { met: reqs.filter((r) => cells[r.id].met).length, total: reqs.length }];
      }));
      const eligible = counts[eligibleTier].met === counts[eligibleTier].total;
      return { ...v, cells, counts, eligible };
    });
    const keyOf = (v) => [v.eligible ? 1 : 0,
      ...(v.eligible ? cfg.rank_eligible_by : cfg.rank_others_by).map((t) => v.counts[TIER_KEY[t]].met)];
    const cmp = (a, b) => {
      const ka = keyOf(a), kb = keyOf(b);
      for (let i = 0; i < Math.max(ka.length, kb.length); i++) if ((ka[i] || 0) !== (kb[i] || 0)) return (kb[i] || 0) - (ka[i] || 0);
      return 0;
    };
    const order = rows.map((v, i) => [v, i]).sort((a, b) => cmp(a[0], b[0]) || a[1] - b[1]).map(([v]) => v);
    order.forEach((v, i) => { v.rank = i && cmp(order[i - 1], v) === 0 ? order[i - 1].rank : i + 1; });
    order.forEach((v) => { v.tied = order.filter((x) => x.rank === v.rank).length > 1; });

    let verdict;
    const top = order.filter((v) => v.rank === 1);
    if (order.length === 1) verdict = { kind: "single", vendors: top, eligible: top[0].eligible };
    else if (!top.length) verdict = { kind: "empty", vendors: [] };
    else if (!top[0].eligible) verdict = { kind: "none", vendors: [], closest: top };
    else verdict = { kind: top.length > 1 ? "tie" : "winner", vendors: top };
    return { vendors: order, requirements, tiers, verdict, eligibleTier };
  }

  // The first requirement a vendor has not met, Required first, as plain words for the summary.
  function firstGap(model, v) {
    const req = model.requirements.find((r) => !v.cells[r.id].met);
    return req ? { req, phrase: plainPhrase(req, v.cells[req.id]) } : null;
  }
  function plainPhrase(req, cell) {
    if (req.kind === "gate") return (cell && cell.missing.length && PART_PLAIN[cell.missing[0]]) || GATE_PLAIN[req.id] || req.name.toLowerCase();
    return req.plain || `that it meets our requirement “${req.name}”`;
  }
  const joinNames = (names) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const wordCount = (text) => String(text).trim().split(/\s+/).filter(Boolean).length;

  // The plain-language summary for the buyer's team: 1 to 3 sentences, 60 words at most, built only
  // from the verdict, the tier counts and the requirements met or missing.
  function teamSummary(model) {
    const vs = model.vendors;
    const n = model.requirements.filter((r) => r.tier === "must").length;
    const prefTotal = model.requirements.filter((r) => r.tier === "nice").length;
    const prefOf = (v) => prefTotal ? ` and ${v.counts.nice.met} of ${prefTotal} preferred ones` : "";
    const close = `This is based on what ${vs.length === 1 ? "the vendor publishes" : "each vendor publishes"}, and a person on our team reviews the final decision.`;
    const v = model.verdict;
    const tries = [];
    if (v.kind === "empty") return "";
    if (v.kind === "single") {
      const x = v.vendors[0];
      const gap = firstGap(model, x);
      if (x.eligible) tries.push(`${x.name} meets all ${n} of our required items${prefOf(x)}.`);
      else {
        tries.push(`${x.name} meets ${x.counts.must.met} of our ${n} required items but has not shown ${gap.phrase}.`);
        tries.push(`${x.name} meets ${x.counts.must.met} of our ${n} required items, so it does not yet meet every one.`);
      }
    } else if (v.kind === "winner") {
      const w = v.vendors[0];
      const lead = `${w.name} is the best fit for our requirements. It meets all ${n} required items${prefOf(w)}`;
      const next = model.vendors.find((x) => x !== w);
      const gap = next && firstGap(model, next);
      if (gap) tries.push(`${lead}, while ${next.name} has not shown ${gap.phrase}.`);
      tries.push(`${lead}.`);
    } else if (v.kind === "tie") {
      const names = v.vendors.map((x) => x.name);
      const lead = `${joinNames(names)} are tied as the best fit for our requirements.`;
      const each = names.length === 2 ? "Both meet" : "Each meets";
      let sep = "nothing in the results separates them yet";
      if (names.length === 2) {
        const [a, b] = v.vendors;
        const req = model.requirements.find((r) => a.cells[r.id].met !== b.cells[r.id].met);
        if (req) {
          const only = a.cells[req.id].met ? a : b;
          sep = `only ${only.name} has shown ${plainPhrase(req, { missing: [] })}`;
        }
      }
      tries.push(`${lead} ${each} all ${n} required items${prefOf(v.vendors[0])}; ${sep}.`);
      tries.push(`${lead} ${each} all ${n} required items; ${sep}.`);
    } else {
      const c = v.closest;
      const lead = "No vendor meets every required item we entered.";
      if (c.length === 1) {
        const gap = firstGap(model, c[0]);
        tries.push(`${lead} ${c[0].name} comes closest, meeting ${c[0].counts.must.met} of ${n}, but has not shown ${gap.phrase}.`);
        tries.push(`${lead} ${c[0].name} comes closest, meeting ${c[0].counts.must.met} of ${n}.`);
      } else {
        tries.push(`${lead} ${joinNames(c.map((x) => x.name))} come closest, each meeting ${c[0].counts.must.met} of ${n}.`);
      }
    }
    tries.push(tries[tries.length - 1]);
    for (const body of tries) {
      const text = `${body} ${close}`;
      if (wordCount(text) <= 60) return text;
    }
    return `${tries[tries.length - 1]} ${close}`;
  }

  // One draft question per requirement a vendor has not fully met: neutral, one question each,
  // built from the requirement and from what the evidence did or did not show.
  function vendorQuestions(model, v) {
    return model.requirements.filter((r) => !v.cells[r.id].met).map((req) => {
      const cell = v.cells[req.id];
      let text;
      if (req.kind !== "gate") {
        text = req.question || `Our checklist includes “${req.name}.” Could you tell us whether you meet this, and point us to where it is documented?`;
      } else if (GATE_PARTS[req.id]) {
        const ask = joinNames(cell.missing.map((p) => PART_ASK[p]));
        const found = cell.status.key === "partial" && cell.present.length ? joinNames(cell.present.map((p) => PART_ASK[p])) : "";
        text = found
          ? `Your public pages explain ${found}. Could you also tell us ${ask}, and point us to where this is published?`
          : `Could you tell us ${ask}, and point us to where this is published?`;
      } else {
        const ask = GATE_ASK[req.id] || `how you meet our ${req.name.toLowerCase()} requirement`;
        text = cell.status.key === "partial"
          ? `For ${req.name.toLowerCase()}, we found part of what we need on your public pages. Could you tell us ${ask}?`
          : `Could you tell us ${ask}?`;
      }
      return { id: req.id, name: req.name, status: cell.status, text };
    });
  }

  // The questions as a plain-text email: subject, greeting, numbered list, closing. Copy only, never sent.
  function questionEmail(vendorName, questions) {
    return [
      `Subject: Questions from our review of ${vendorName}`,
      "",
      `Hello [Contact name], we are reviewing ${vendorName} and have a few questions.`,
      "",
      ...questions.map((q, i) => `${i + 1}. ${q.text}`),
      "",
      "Thank you for your help. We look forward to your reply.",
      "",
      "Best regards,",
      "[Your name]",
    ].join("\n");
  }

  const api = {
    GROUP_LABELS, GATE_ORDER, byGateOrder, pageName, siteName, titleCase, verdictWord, ruleName, ruleStatus, decidingRule, verdictLabel, quoteCounts, decidingSentence, runCounts, sortFixes, parseRoute,
    SKIP_REASONS, gateKey, stepDecision, reviewProgress, canGeneratePlan, planModel, ruleGroups, verdictSummary, ordinal, rankVendors, standings,
    TIER_KEY, TIER_ORDER, TIER_LEGEND, defaultChecklist, buyerRequirements, requirementCell, resultsModel, teamSummary, vendorQuestions, questionEmail, wordCount,
  };
  root.Dash = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
