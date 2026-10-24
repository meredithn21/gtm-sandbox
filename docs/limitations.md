# Limitations

- **No temperature control.** The Claude Code and Codex CLIs don't expose temperature, so we run every test at least 3 times and report how often runs agree.
- **Token and cost numbers.** Token counts come from each CLI's own report. Codex counts include its built-in agent instructions, so its input tokens run higher than the prompt alone. Costs are not billed per call on subscription plans.
- **Codex has no separate system prompt in exec mode.** We put the agent's instructions at the top of the prompt instead.
- **Simulated reading only.** Agents read page text we hand them. We don't test how real crawlers (GPTBot, ClaudeBot) fetch pages, and we skip JavaScript-heavy sites.
