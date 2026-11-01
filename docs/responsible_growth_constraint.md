# Responsible Growth Constraint

Status: **PROPOSED**, for team decision (Phase 2). Owner: Costas. The Phase 2 guidance asks for at least one commercially useful capability the team deliberately chooses not to build, and why.

## The capability we propose not to build

**Vettro will not write website copy for vendors, and will not create or serve separate pages for AI agents that people do not see.**

In practice, that rules out three features:

1. **Auto-written fixes.** A model drafting the missing pricing, security or data-handling text for the vendor to paste onto its site.
2. **Agent-only pages.** Generating a version of the vendor's pages that is served only to AI crawlers and agents.
3. **One-click publishing.** Pushing either of the above to the vendor's website or content system.

## Why it is commercially attractive

- It closes the loop. Today the report tells a marketer what is missing. A tool that also writes and publishes the fix saves the marketer's time and makes re-runs pass faster.
- It supports the recurring plan. Fix, re-run and track progress is the Monitor tier's value; automated fixes would make it stickier.
- The market already sells it. The team's research found AI-search vendors offering agent-facing site layers (for example Scrunch, now part of Sitecore). Verify the current product details before citing this externally.

## Why we will not build it

1. **It would undermine the product's one promise.** Every finding is tied to a quote from a page a person can read. Pages written only for agents break that link: a buyer's agent would see claims the buyer cannot check.
2. **It turns a diagnosis into a persuasion tool.** The team's research found evidence that AI ratings can be shifted by authority claims that are not true. A tool that writes "agent-friendly" claims at scale invites exactly that. Cite the source from the Sandbox Research Report before using this point in the deck.
3. **A wrong claim causes real harm.** If generated text states a certification, data region or uptime the vendor does not have, a buyer could rely on it, and the vendor carries the legal risk. Today no model writes vendor advice at all (`docs/responsible_deployment_map.md`); this keeps it that way.
4. **It conflicts with how we test.** The harness measures whether evidence exists on public pages. If Vettro also wrote those pages, it would be grading its own work.

## What we do instead

- Improvement steps are fixed text from the rulebook. They say what to publish ("Publish the price per user or per seat, with the currency, on the pricing page."), not what to say.
- The vendor's own team writes the copy, on pages people and agents both see.
- The marketer approves or skips each step, and the Plan PDF goes to the people who change the site.

## Cost of this choice

- Lower revenue per account: no paid "fix it for me" upsell.
- Slower time to a passing report, which may reduce re-runs in the Monitor tier.
- A competitor that does offer automated fixes will look more complete in a feature comparison.

## What would change this decision

- Customers in testing say the report is useful only if Vettro writes the fix. Then consider drafting copy that the vendor must review, that is visible to people, and that is clearly labeled as a draft. Never agent-only pages.
- An industry standard emerges for machine-readable vendor facts (for example a published trust or security file that people can also read). Helping vendors fill in that standard from their real documents would not raise the same concerns.

## Other candidates considered

| Candidate | Why not chosen as the main constraint |
|---|---|
| Selling aggregated data on which requirements buyers check | Attractive, but there are no customer runs yet to aggregate; revisit before any data product |
| Automatic alerts when a competitor's pages change | Useful, but lower risk; can be governed by the competitor naming rule instead |
| Letting vendors pay to rank higher | Already ruled out in the deployment map as a "never" |

## Decision

| Option | Team vote |
|---|---|
| Adopt this constraint as written | |
| Adopt with changes (note them) | |
| Choose a different constraint | |

Agreed on: ______
