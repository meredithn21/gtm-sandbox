# AI Use Record

## Models and access
- Buyer and seller models are called through the Claude Code CLI (`claude -p`) and the Codex CLI (`codex exec`), signed in with subscription plans, not API keys.
- Exact model names are recorded in every run file.

## Prompts used, what the AI wrote, what we changed
| Date | Tool | Prompt / task | What the AI produced | What we changed |
|---|---|---|---|---|
| 2026-10-24 | Claude Code (desktop app) | Set up the repo skeleton and `src/llm.py` calling the Claude Code and Codex CLIs | Folder layout, starter files, `call_llm()` for both CLIs | Chose CLIs over APIs to avoid buying credits; checked with one test call per provider |
| 2026-10-24 | Claude Code (desktop app) | Collect Asana's public pages as text for the first test vendor | Four page files plus `vendor.json`; left out status, privacy and apps pages with reasons | Cut duplicate plan cards and the comparison table from pricing; checked FAQ questions were kept |
| 2026-10-24 | Claude Code (desktop app) | Build the round loop (guide steps 6-7): ingest, retrieve, agents, simulate | Section-based passages, BM25 search, buyer/seller prompts with strict JSON parsing and one retry, run file and summary | Searched with question + evidence after the question alone missed pricing and docs; counted partial must-haves as giving up; ran Asana twice (same verdicts both times) and checked all quotes appear on their pages |
| 2026-10-24 | Claude Code (desktop app) | Build the quote checker (guide step 9) with unit tests, including fabricated quotes | `verify.py`; 18 checker tests; an end-to-end harmful-error test with stand-in agents; decision rule now needs a buyer pass plus a verified quote | Added curly-quote normalization so copying artifacts don't cause false flags; kept matching strict otherwise; ran Asana a third time (same verdicts, 19/19 quotes verified) |
| 2026-10-24 | Claude Code (desktop app) | Build scoring (guide step 10): coverage with must-haves separate, gave-up round, density slot | `score.py` with the decision rule moved into it; 11 scoring tests; CLI to score saved runs | Added a human-review count and guarded against dividing by zero; left density empty for Interviewer 2; scored both Asana runs (identical: 3/5 rules, 2/3 must-haves, gave up at round 5) |
| 2026-10-24 | Claude Code (desktop app) | Collect pages for Asana's competitors (Teamwork.com, Smartsheet, Adobe Workfront) and the practice vendor (monday.com) | Page files and vendor.json for four vendors; extractor moved into tools/; browser copies for Adobe and monday.com pages, each checked against a browser-computed SHA-256 | Caught and fixed one non-breaking space the copy had changed; fixed passage splitting for single-newline lists after Workfront's certifications weren't retrievable; checked retrieval for every rule and vendor without model calls |
