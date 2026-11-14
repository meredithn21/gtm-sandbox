# Archive: work-management vendors (Oct 2026)

Archived Nov 13 2026, when testing moved to U.S. financial-data integration vendors. Nothing here is used by the engine or the dashboard. To bring a vendor back, move its folder to `data/vendors/` and its runs to `runs/`, then run `python -m src.report`.

- `vendors/`: the public pages collected on 2026-10-24 for Asana, Smartsheet, Teamwork.com and Adobe Workfront (test vendors), and monday.com (practice vendor for tuning the keyword baseline). Each `vendor.json` records URLs and collection method.
- `runs/`: the five saved runs, all on baseline rulebook v0.1.

The unit tests still use these pages as fixtures (quote check, harmful-error case, test runner, the retrieval miss in `docs/failure_log_phase2.csv`); see `tests/archive.py`.
