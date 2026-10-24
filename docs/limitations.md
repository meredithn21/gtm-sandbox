# Limitations

- **No temperature control.** The Claude Code and Codex CLIs don't expose temperature, so we run every test at least 3 times and report how often runs agree.
- **Token and cost numbers.** Token counts come from each CLI's own report. Codex counts include its built-in agent instructions, so its input tokens run higher than the prompt alone. Costs are not billed per call on subscription plans.
- **Codex has no separate system prompt in exec mode.** We put the agent's instructions at the top of the prompt instead.
- **Simulated reading only.** Agents read page text we hand them. We don't test how real crawlers (GPTBot, ClaudeBot) fetch pages, and we skip JavaScript-heavy sites.
- **The seller sees only the top 3 passages per question**, ranked by keyword search (BM25). Evidence outside those 3 counts as "not published" even when the vendor does publish it. First Asana run: the data regions (Europe, Australia, Japan) are on the trust page but weren't retrieved, so data handling was rated partial.
- **The search query includes the rule's evidence standard**, not just the question. With the question alone, keyword search missed Asana's plan prices and developer docs. The evidence text is the buyer's stated requirement, so this is like a buyer explaining what they need to see.
- **The search index differs slightly from the page text.** Each passage is indexed with its page title, and short button labels ("Learn more", "Read documentation") are left out of the index. Passages shown to the seller are unchanged page text.
- **"Partial" on a must-have ends the evaluation.** The guide's decision rule shortlists only if every must-have passes, but defines the gave-up round as the first fail or unverified. We count partial as not passing so the two agree. The team should confirm this.
- **The quote checker confirms the words are on the page, not that they support the claim.** A real quote can be used to back an answer it doesn't support (for example, quoting "Has a status page" as proof of an SLA). Judging relevance is the buyer agent's job, and it can be wrong.
- **Quote matching ignores case, extra whitespace, and curly vs. straight quotes and dashes.** Nothing looser: a quote with one changed word, or spliced with "...", fails.
- **Run files from before the quote checker** (20261024T193546Z) have `preliminary_decision`, no `quote_check` per round, and no scores. `python -m src.score` fills in the quote check when scoring them.
- **Information density is not scored yet.** `score.py` has a slot for it; Interviewer 2 defines it first. It will be a heuristic we define (countable specifics per 100 words), not a validated measure.
