"""Keyword checklist baseline. No model calls. Owned by the evaluation lead.

Not built yet. To build it, add one function here and run_tests.py picks it up:

    def check_vendor(vendor_folder: str) -> dict[str, dict]:
        # For each rule in the vendor's rulebook (config/rulebooks/), search every page of the vendor
        # (src.ingest.load_vendor(vendor_folder)["pages"]) with that rule's regex patterns
        # from config/baseline_patterns.yaml. A rule passes if any pattern matches.
        return {
            "security_cert": {"result": "pass", "match": "SOC 2 (Type 2)", "page": "pages/trust.md"},
            "pricing": {"result": "fail", "match": None, "page": None},
            ...
        }

Rules for a fair baseline: "pass" or "fail" only; tune the patterns on the practice
vendor (monday.com) and never on a test vendor; then freeze them with a date before
any test results are read.
"""
