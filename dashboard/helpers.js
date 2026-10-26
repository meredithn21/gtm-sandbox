// Pure display helpers for the dashboard: no DOM, no fetching. Loaded before app.js in the
// browser and tested from tests/test_dashboard_helpers.py. They only read fields the report
// files already contain; nothing here scores or verifies anything.

(function (root) {
  // "data_handling" -> "Data handling"
  function ruleName(id) {
    const s = String(id || "").replace(/_/g, " ");
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // Status chip for one rule row. Every status pairs an icon with text.
  function ruleStatus(rule) {
    if (rule.verdict === null || rule.verdict === undefined) return { key: "none", icon: "–", label: "No verdict" };
    if (rule.met) return { key: "met", icon: "✓", label: "Met" };
    if (rule.verdict === "partial") return { key: "partial", icon: "!", label: "Partial · not met" };
    return { key: "not-met", icon: "✕", label: "Not met" };
  }

  // The must-have that decided a rejection: the first one not met, in rulebook order.
  function decidingRule(report) {
    if (report.verdict.decision !== "rejected") return null;
    return report.rules.find((r) => r.must_have && !r.met) || null;
  }

  function verdictLabel(decision) {
    return decision === "shortlisted" ? "Passes" : "Does not pass";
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
    if (!rule) return "The buyer found every must-have met, each backed by a quote verified on the vendor's page.";
    const name = ruleName(rule.rule_id).toLowerCase();
    const why = rule.verdict === "pass"
      ? "the buyer accepted it, but none of the seller's quotes could be found on the cited page."
      : (rule.buyer_reason || rule.error || "no reason was recorded.");
    return `The buyer rejected this vendor on ${name}, a must-have: ${why}`;
  }

  // Must-haves met and rules met for a run listed in index.json.
  function runCounts(indexRun) {
    const rules = Object.values(indexRun.rules || {});
    const must = rules.filter((r) => r.must_have);
    return {
      mustMet: must.filter((r) => r.met).length, mustTotal: must.length,
      met: rules.filter((r) => r.met).length, total: rules.length,
    };
  }

  // Must-haves first; otherwise keep the rulebook order.
  function sortFixes(fixes) {
    return fixes.map((f, i) => [f, i])
      .sort((a, b) => (b[0].must_have - a[0].must_have) || (a[1] - b[1]))
      .map(([f]) => f);
  }

  // "#evidence/<run id>" -> { view: "evidence", runId: "<run id>" }
  function parseRoute(hash, views) {
    const [view, ...rest] = String(hash || "").replace(/^#/, "").split("/");
    return { view: views.includes(view) ? view : views[0], runId: rest.join("/") || null };
  }

  // ---------- Improvement plan ----------
  // `reviews` is one run's saved decisions: { <step id>: {status, skip_reason, note, edited_text, reviewed_at}, _meta }.

  const SKIP_REASONS = {
    already_published: "Already on our site (the search missed it)",
    not_priority: "Not a priority now",
    cannot_change: "Can't change this (legal, product or policy limits)",
  };

  // A step's decision. Anything else, including the old Approved / Rejected / Edited, is "To review".
  function stepDecision(entry) {
    const e = entry || {};
    if (e.status === "In plan") return { status: "In plan", skip_reason: null };
    if (e.status === "Skipped" && SKIP_REASONS[e.skip_reason]) return { status: "Skipped", skip_reason: e.skip_reason };
    return { status: "To review", skip_reason: null };
  }

  // Gates that have steps, must-haves first.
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
    if (!p.total) return { ok: false, reason: "Nothing to plan: every must-have gate was met." };
    const left = p.total - p.decided;
    if (left) return { ok: false, reason: `${left} ${left === 1 ? "step still needs" : "steps still need"} a decision.` };
    return { ok: true, reason: null };
  }

  // The plan document's content, in order: steps in the plan grouped by gate, then skipped steps.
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
        inPlan.push({ rule_id: g.rule_id, must_have: g.must_have, buyer_reason: g.buyer_reason,
          steps: steps.map((s, i) => ({ ...s, number: i + 1 })) });
      }
    }
    return { inPlan, skipped, order: inPlan.flatMap((g) => g.steps.map((s) => s.step_id)) };
  }

  const api = {
    ruleName, ruleStatus, decidingRule, verdictLabel, quoteCounts, decidingSentence, runCounts, sortFixes, parseRoute,
    SKIP_REASONS, stepDecision, reviewProgress, canGeneratePlan, planModel,
  };
  root.Dash = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
