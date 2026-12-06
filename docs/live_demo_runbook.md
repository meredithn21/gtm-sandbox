# Live demo runbook (Dec 8 class demo)

The live test runs 1 to 3 rules for one saved vendor through the Anthropic and OpenAI APIs, on saved pages only. It is one part of a 12-minute slot with a 4½-minute live walkthrough. If anything below fails, use the fallback; do not debug on stage.

Placeholders marked **[TEAM]** need a decision from the team.

## 1. The day before

- [ ] Make two demo keys: one Anthropic key and one OpenAI key, each with a low spend limit. Default models (used when the model-name fields are left blank): `claude-sonnet-5-5` (seller) and `gpt-6.2-sol` (buyer), chosen Dec 6; set in `config/settings.live.yaml`. Write the names used into the slide notes.
- [ ] On Vercel, set `LIVE_ENABLED=1` on the environment the demo will use (Preview for the `live-demo` branch, or Production), and redeploy. Optional: `LIVE_DEMO_CODE` if the page should ask for a code.
- [ ] Open `<site>/#live`, open **AI Settings**, paste both keys (model names are optional), choose **Test & Connect**. Both lines should say "connected". Then pick the demo vendor and one rule, and run it once. Note the time it took. **[TEAM: which vendor and rule]**
- [ ] Record a screen capture of a good live run (the fallback recording).
- [ ] Rehearse offline with no keys if you like: `LIVE_ENABLED=1 python -m tools.dev_live_server --fake`, then http://127.0.0.1:8787/#live (stand-in results, not evidence).

## 2. Before sharing the screen

- [ ] Open `<site>/#live` in a fresh tab **before** sharing the screen, so the keys are never on screen. Open **AI Settings**, paste both keys, choose **Test & Connect**, and wait for "Connected".
- [ ] Close the **AI Settings** panel. Pick the vendor and the rule, but don't run yet.
- [ ] In a second tab, open the saved Vettro Verdict report for the same vendor (fallback).
- [ ] Have the fallback recording open and paused.
- [ ] Keep the run to one rule: each rule is two model calls, and 6 requests a minute is the limit per function instance (Test & Connect counts).

## 3. The 4½-minute walkthrough: live-test steps

**[TEAM: fit these into the slide order and the speaker's script; slide 7 wording is not written yet.]**

1. On `#live`, say what is about to happen: a simulated seller answers one rule using only three passages from the vendor's saved public pages, and a separate buyer from a different model family rates the answer.
2. Choose **Run Live Test**. While the loader shows "Checking 1 rule on saved pages", point out that nothing is browsing the web.
3. When the row appears, read the result chip (Met, Partial or Not Met) and "{x} of {y} quotes verified". Open a quote: it is checked word for word against the saved page by code, not by AI.
4. Read the buyer's note, and say it is model text.
5. Switch to the saved Vettro Verdict report for the same vendor to show the full picture (verdict, Requirements, Insights).

## 4. If it fails

| What you see | What to do |
|---|---|
| "Live testing is switched off or not reachable right now." | Use the saved report tab, then the recording. |
| Test & Connect says a key was rejected or a model name isn't recognised | Off screen, fix the key or model name. If not fixable in seconds, use the fallback. |
| "Too many tests just now. Wait a minute." | Use the saved report; don't retry on stage. |
| "Ran out of time." or "The model call failed. Try again." | Say so plainly and switch to the recording. Don't retry more than once. |
| Anything else | Saved report, then recording. |

## 5. After the demo

- [ ] On Vercel, remove `LIVE_ENABLED` (and `LIVE_DEMO_CODE`, and any key or model variables if you set them) and redeploy. `/api/live` then answers 503.
- [ ] Delete both demo keys at the providers: the Anthropic Console and the OpenAI platform.
- [ ] Close the browser tab that held the keys (or choose **Disconnect** in the AI Settings panel).
- [ ] Note the model names, date and any failure in `docs/failure_log_phase2.csv` if something went wrong.
