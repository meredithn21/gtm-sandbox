// Pure display helpers for the dashboard: no DOM, no fetching. Loaded before app.js in the
// browser and tested from tests/test_dashboard_helpers.py. They only read fields the report
// files already contain; nothing here scores or verifies anything.

(function (root) {
  // Title Case for labels (BRAND.md): major words capitalized, short articles, conjunctions and
  // prepositions lowercase unless first or last, both parts of hyphenated words, AI/PDF/ID kept.
  const SMALL_WORDS = new Set(["a", "an", "the", "and", "or", "but", "nor", "of", "in", "on", "to", "by", "for", "at", "as", "vs"]);
  // Acronyms in rule names (rulebook v0.3: "F2 SOC 1 Type II", "H1 Business Associate Agreement").
  const KEEP_CAPS = new Set(["AI", "PDF", "ID", "URL", "SOC", "II", "PCI", "DSS", "HIPAA", "HITRUST", "BAA", "SLA", "API", "EHR"]);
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
  const GROUP_LABELS = { must: "Required", nice: "Preferred" };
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
  // Rulebook v0.5 rows (status_rule "v0.5") carry their status from the run's evaluation: Partial and
  // Gated are Incomplete, Needs Page Check (not_retrieved) and Not Collected are our search gaps, never shown as Not Met.
  const V05_STATUS = {
    met: { key: "met", icon: "✓", label: "Met" },
    partial: { key: "partial", icon: "!", label: "Incomplete" },
    gated: { key: "partial", icon: "!", label: "Incomplete" },
    not_retrieved: { key: "none", icon: "–", label: "Needs Page Check" },
    not_collected: { key: "none", icon: "–", label: "Not Collected" },
  };
  function ruleStatus(rule) {
    if (rule.verdict === null || rule.verdict === undefined) return { key: "none", icon: "–", label: "No Verdict" };
    if (rule.status_rule) return V05_STATUS[rule.status] || { key: "not-met", icon: "✕", label: "Not Met" };
    if (rule.met) return { key: "met", icon: "✓", label: "Met" };
    if (rule.verdict === "partial") return { key: "partial", icon: "!", label: "Incomplete" };
    return { key: "not-met", icon: "✕", label: "Not Met" };
  }

  // A rule decides a rejection when it is a knockout. Runs saved before tiers have no knockout
  // field, and there every must-have was a knockout.
  const isKnockout = (r) => (r.knockout === undefined ? Boolean(r.must_have) : Boolean(r.knockout));

  // The gate that decided a rejection: the first knockout whose Knockout piece isn't met, in run
  // order. Rows without knockout_piece_met (older runs) count the whole rule, as before.
  // Rulebook v0.5 runs name it (verdict.decided_by).
  function decidingRule(report) {
    if (report.verdict.decision !== "rejected") return null;
    if (report.verdict.decided_by) return report.rules.find((r) => r.rule_id === report.verdict.decided_by) || null;
    return report.rules.find((r) => isKnockout(r) && !r.met && r.knockout_piece_met !== true) || null;
  }

  // The verdict in shortlist words. It is never a colored pill: on every page the pill colors mean one gate's
  // result (Met, Incomplete, Not Met), so the verdict uses its own words in plain Ink text.
  // shortlisted_with_gaps (rulebook v0.3): every knockout's key evidence found, a required rule not met.
  function verdictLabel(decision) {
    if (decision === "shortlisted") return "On the Shortlist";
    if (decision === "shortlisted_with_gaps") return "On the Shortlist, With Gaps";
    if (decision === "pending_review") return "Pending Review";  // rulebook v0.5: a dealbreaker needs a person
    return "Off the Shortlist";
  }

  // The large word in the verdict box: the same words as everywhere else.
  const verdictWord = verdictLabel;

  // The counts shown beside the verdict (display only; the decision is unchanged): gates Met in each group,
  // always in this order: Dealbreakers (knockout gates), Other Required (the rest of the required gates),
  // Preferred. Partial is not Met. A group with no gates in the run is left out. Runs of the original
  // five-rule rulebook have no dealbreaker tier and return null (verdict words only): told by the run's
  // rulebook id when present (index.json gives a path, a run file {path, version}), otherwise by no
  // explicit knockout gate in the run.
  const SCORECARD_GROUPS = [["dealbreakers", "Dealbreakers"], ["required", "Other Required"], ["preferred", "Preferred"]];

  function hasDealbreakerTier(run, rules) {
    const id = typeof run.rulebook === "string" ? run.rulebook : run.rulebook && run.rulebook.path;
    if (id) return /regulated_v/.test(id);
    return rules.some((r) => r.knockout === true);
  }

  function scorecard(run) {
    const rules = Array.isArray(run.rules) ? run.rules : Object.values(run.rules || {});
    if (!hasDealbreakerTier(run, rules)) return null;
    const members = {
      dealbreakers: rules.filter((r) => isKnockout(r)),
      required: rules.filter((r) => r.must_have && !isKnockout(r)),
      preferred: rules.filter((r) => !r.must_have),
    };
    return SCORECARD_GROUPS.filter(([key]) => members[key].length).map(([key, label]) => {
      const total = members[key].length, met = members[key].filter((r) => r.met).length;
      return { key, label, met, total, text: `${label} ${met} of ${total}` };
    });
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
    if (report.verdict.decision === "pending_review") {
      const held = report.rules.find((r) => r.rule_id === report.verdict.decided_by);
      return `${held ? ruleName(held.rule_id) : "A dealbreaker gate"} needs a person to check the evidence before there is a verdict.`;
    }
    if (rule && report.verdict.decided_by) {
      return `No verified quote clears ${ruleName(rule.rule_id).toLowerCase()}, a dealbreaker gate. The buyer's note: ${rule.buyer_reason || rule.error || "none recorded."}`;
    }
    if (!rule && report.verdict.decision === "shortlisted_with_gaps") {
      const ids = report.verdict.gaps || report.rules.filter((r) => r.must_have && !isKnockout(r) && !r.met).map((r) => r.rule_id);
      return `The buyer found the key evidence for every dealbreaker gate, but ${ids.length} required ${ids.length === 1 ? "gate is" : "gates are"} not fully met: ${ids.map((id) => ruleName(id)).join(", ")}.`;
    }
    if (!rule && report.verdict.required_score !== undefined) {
      return "Every dealbreaker gate is met, no required gate is Not Met, and the required score reaches the bar.";
    }
    if (!rule) return "The buyer found every required gate met, each backed by a quote verified on the vendor's page.";
    const name = ruleName(rule.rule_id).toLowerCase();
    const why = rule.verdict === "pass"
      ? "the buyer accepted it, but none of the seller's quotes could be found on the cited page."
      : (rule.buyer_reason || rule.error || "no reason was recorded.");
    const kind = rule.knockout === undefined ? "a required gate" : "a dealbreaker gate";
    return `The buyer rejected this vendor on ${name}, ${kind}: ${why}`;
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
    if (report.verdict.decision === "pending_review") {
      return { chip: { key: "partial", label: "Pending Review" }, sentence: decidingSentence(report) };
    }
    if (!rule && report.verdict.decision === "shortlisted_with_gaps") {
      const gaps = (report.verdict.gaps || report.rules.filter((r) => r.must_have && !isKnockout(r) && !r.met).map((r) => r.rule_id)).map(ruleName);
      return { chip: { key: "partial", label: "Every Dealbreaker Met" },
               sentence: `Gaps to fix: ${gaps.join(", ")}.` };
    }
    if (!rule && report.verdict.required_score !== undefined) {
      return { chip: { key: "met", label: "Every Dealbreaker Met" }, sentence: decidingSentence(report) };
    }
    if (!rule) return { chip: { key: "met", label: "Every Required Gate Met" }, sentence: "Each required gate is backed by a verified quote." };
    return { chip: { key: "not-met", label: "Failed a Required Gate" }, sentence: `Deciding rule: ${ruleName(rule.rule_id)}.` };
  }

  // Dollar amounts: rounded up to the next cent, two decimals, thousands separators.
  // 0.3191 -> "$0.32", 0.3 -> "$0.30", 1234.561 -> "$1,234.57". The inner toFixed drops float noise
  // (0.1 + 0.2 must stay $0.30, not round up to $0.31).
  function money(n) {
    const cents = Math.ceil(Number((Number(n) * 100).toFixed(6)));
    return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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
        const ko = run.knockouts_cleared;
        return { vendor: run.vendor, folder: run.vendor_folder, run_id: run.run_id,
                 passes: run.decision === "shortlisted", mustMet: c.mustMet, met: c.met,
                 standing: run.decision === "shortlisted" ? 3 : run.decision === "shortlisted_with_gaps" ? 2
                   : run.decision === "pending_review" ? 1 : 0,
                 koShare: ko && ko.total ? ko.cleared / ko.total : 0,
                 requiredScore: run.required_score ?? null, preferredScore: run.preferred_score ?? null };
      });
    // Rulebook v0.5 runs rank by verdict, share of knockouts cleared, required score, then preferred score;
    // earlier runs by verdict, required gates met, then rules met. Runs of different rulebooks are never compared.
    const v05 = entries.length > 0 && entries.every((e) => e.requiredScore !== null);
    const key = (e) => (v05 ? [e.standing, e.koShare, e.requiredScore ?? 0, e.preferredScore ?? 0] : [e.standing, e.mustMet, e.met, 0]);
    const better = (a, b) => { const ka = key(a), kb = key(b); for (let i = 0; i < 4; i++) if (ka[i] !== kb[i]) return kb[i] - ka[i]; return 0; };
    entries.sort(better);
    entries.forEach((e, i) => {
      e.rank = i && better(entries[i - 1], e) === 0 ? entries[i - 1].rank : i + 1;
    });
    entries.forEach((e) => { e.tied = entries.filter((x) => x.rank === e.rank).length > 1; });
    return { ranked: entries.length >= 2, total: entries.length, entries, byScore: v05 };
  }

  // Vendors are only compared on the same rulebook. This narrows index.json to one rulebook:
  // its runs, the vendors tested on it (by run or by default), and its rules as table columns.
  // Older index files have no rulebooks; they are returned unchanged.
  function scopeIndex(index, rulebook) {
    if (!rulebook || !index.rulebooks || !index.rulebooks[rulebook]) return index;
    const runs = (index.runs || []).filter((r) => (r.rulebook || null) === rulebook);
    const tested = new Set(runs.map((r) => r.vendor_folder));
    const vendors = (index.vendors || []).filter((v) => tested.has(v.folder) || v.rulebook === rulebook);
    return { ...index, runs, vendors, rules: index.rulebooks[rulebook] };
  }

  // The Methods page: the rules of the rulebook it explains (index.methods_rulebook), split into the
  // Required and Preferred containers in rulebook order. Each rule carries its front-facing copy
  // ("methods": headline, looks, short, note); a rule without copy falls back to its question.
  function methodsModel(index) {
    const rules = (index.rulebooks && index.rulebooks[index.methods_rulebook]) || index.rules || [];
    const card = (r) => {
      const copy = r.methods || {};
      return { id: r.id, name: r.name ? titleCase(r.name) : ruleName(r.id), knockout: Boolean(r.knockout),
               headline: copy.headline || r.question, looks: copy.looks || [], short: copy.short || null,
               note: copy.note || null };
    };
    return { must: rules.filter((r) => r.must_have).map(card), nice: rules.filter((r) => !r.must_have).map(card) };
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
    // The fixed gate order, as on the page: Required before Preferred, each in the report's rule order (the
    // rulebook's run order); the baseline gates keep GATE_ORDER. Gates with steps and gates added whole interleave.
    const rulePos = new Map((report.rules || []).map((r, i) => [r.rule_id, i]));
    const at = (g) => (rulePos.has(g.rule_id) ? rulePos.get(g.rule_id) : Infinity);
    const ordered = byGateOrder([...inPlan].sort((a, b) => (Number(Boolean(b.must_have)) - Number(Boolean(a.must_have))) || (at(a) - at(b))));
    return { inPlan: ordered, skipped, order: ordered.flatMap((g) => g.steps.map((s) => s.step_id)) };
  }

  const api = {
    GROUP_LABELS, GATE_ORDER, byGateOrder, isKnockout, scopeIndex, methodsModel, pageName, siteName, titleCase, verdictWord, ruleName, ruleStatus, decidingRule, verdictLabel, scorecard, quoteCounts, decidingSentence, runCounts, sortFixes, parseRoute,
    SKIP_REASONS, gateKey, stepDecision, reviewProgress, canGeneratePlan, planModel, ruleGroups, verdictSummary, ordinal, money, rankVendors, standings,
  };
  root.Dash = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
