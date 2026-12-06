# Data decision table

| Vendor | Real or synthetic | Source URLs | Date collected | Notes |
|---|---|---|---|---|
| Asana | Real | asana.com/pricing, asana.com/trust, trustcenter.asana.com, developers.asana.com/docs/overview | 2026-10-24 | First test vendor. Status page excluded: uptime shown only as graphics. See data/vendors/asana/vendor.json. |
| Teamwork.com | Real | teamwork.com/pricing, teamwork.com/security, apidocs.teamwork.com | 2026-10-24 | Test vendor (Asana competitor). Prices garbled without JavaScript ("&9 .99"); uptime stated as a goal. |
| Smartsheet | Real | smartsheet.com/pricing, smartsheet.com/trust, smartsheet.com/trust/security, developers.smartsheet.com | 2026-10-24 | Test vendor (Asana competitor). Monthly and yearly prices run together as plain text ("$129"). |
| Adobe Workfront | Real | business.adobe.com Workfront pricing, adobe.com/trust, adobe.com compliance list, Experience League API docs | 2026-10-24 | Test vendor (Asana competitor). Three pages copied from a browser and hash-checked; no prices published; Workfront named only in a compliance footnote. |
| monday.com | Real | monday.com/pricing, monday.com/trustcenter, developer.monday.com | 2026-10-24 | **Practice vendor: keyword-baseline tuning only, excluded from all scored tests.** |

## Live test (Dec 2026)

During a live test (`#live`), no new data is collected: the function reads the saved pages in `data/vendors/` (the ten fintech vendors collected Nov 13 2026) and sends, per rule, the rule text and up to three saved public passages to Anthropic (seller) and the rule text plus the seller's reply to OpenAI (buyer). API keys pasted in the AI Settings panel on `#live` are request-scoped: held in the browser tab's memory, sent in headers, never stored or logged by the function. Results are shown in the browser and not saved as run files.

Note: the vendor table above still lists the October 2026 work-management vendors, which are archived in `archive/2026-10-work-management/`. The current vendor list is `data/collection_checklist.csv`.
