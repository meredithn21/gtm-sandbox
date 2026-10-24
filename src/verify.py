"""Quote checker: every quote must appear in its cited page. No model calls.

This is the main guard against the seller inventing features. A quote is verified
only if its text appears in the page it cites, after lowercasing, collapsing
whitespace, and treating curly and straight quotes and dashes as the same.
Nothing looser: no fuzzy matching, no partial matches, no ellipsis splicing.

Usage (recheck a saved run):  python -m src.verify runs/<run_id>.json
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import PurePosixPath

# Typographic characters models often swap for plain ones when copying text.
_CHAR_MAP = str.maketrans({
    "‘": "'", "’": "'", "“": '"', "”": '"',
    "–": "-", "—": "-", " ": " ",
})


def normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text.translate(_CHAR_MAP).lower()).strip()


def _resolve_source(source: str, pages: dict[str, str]) -> str | None:
    """Match a cited path to a page key, accepting "trust.md" or a longer path for "pages/trust.md"."""
    if source in pages:
        return source
    name = PurePosixPath(source).name
    matches = [key for key in pages if PurePosixPath(key).name == name]
    return matches[0] if len(matches) == 1 else None


def check_quote(quote: dict, pages: dict[str, str]) -> dict:
    """Return the quote with "verified", a "reason", and "found_on" if it sits on a different page."""
    text, source = quote.get("text", ""), quote.get("source", "")
    result = {"text": text, "source": source, "verified": False, "reason": "", "found_on": None}
    needle = normalize(text)
    if not needle:
        result["reason"] = "empty quote"
        return result

    page_key = _resolve_source(source, pages)
    if page_key and needle in normalize(pages[page_key]):
        result.update(verified=True, reason="found on cited page")
        return result

    elsewhere = [key for key, page in pages.items() if key != page_key and needle in normalize(page)]
    if elsewhere:
        result.update(reason="text is on a different page than cited", found_on=elsewhere[0])
    elif page_key is None:
        result["reason"] = "cited page does not exist"
    else:
        result["reason"] = "text not found on any page"
    return result


def check_reply(reply: dict, pages: dict[str, str]) -> dict:
    """Check every quote in one seller reply and classify the reply as a whole.

    status:
      not_published        the seller said the information is not published
      supported            claims information and every quote is verified
      partially_supported  claims information; some quotes verified, some not
      unsupported          claims information but no quote is verified (flagged)
    """
    quotes = [check_quote(q, pages) for q in reply.get("quotes", [])]
    verified = sum(q["verified"] for q in quotes)
    if not reply.get("published"):
        status = "not_published"
    elif verified == 0:
        status = "unsupported"
    elif verified < len(quotes):
        status = "partially_supported"
    else:
        status = "supported"
    return {
        "rule_id": reply.get("rule_id"),
        "status": status,
        "quotes": quotes,
        "verified_count": verified,
        "unverified_count": len(quotes) - verified,
    }


def main() -> None:
    from src.ingest import load_vendor

    run = json.loads(open(sys.argv[1]).read())
    pages = load_vendor(run["vendor_folder"])["pages"]
    for r in run["rounds"]:
        reply = r["seller"]["reply"]
        if reply is None:
            print(f"{r['rule_id']:17} no seller reply")
            continue
        check = check_reply(reply, pages)
        print(f"{r['rule_id']:17} {check['status']:20} {check['verified_count']}/{len(check['quotes'])} quotes verified")
        for q in check["quotes"]:
            if not q["verified"]:
                print(f"    NOT VERIFIED ({q['reason']}): {q['text'][:100]}")


if __name__ == "__main__":
    main()
