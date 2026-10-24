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

  const api = { ruleName, ruleStatus, decidingRule, verdictLabel, quoteCounts, decidingSentence, runCounts, sortFixes, parseRoute };
  root.Dash = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
