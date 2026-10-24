"""Load and split the vendor pages.

Pages are split at headings into sections, and short neighbouring sections are
merged so each passage carries enough context (a plan name with its price, an
FAQ question with its answer). Passages never cross page boundaries.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

VENDORS_DIR = Path(__file__).resolve().parent.parent / "data" / "vendors"
MIN_WORDS = 40   # sections shorter than this merge with the next one
MAX_WORDS = 160  # stop merging once a passage reaches this size


@dataclass
class Passage:
    id: str        # e.g. "pages/pricing.md#3"
    source: str    # e.g. "pages/pricing.md", the path quotes must cite
    text: str
    page_title: str  # first line of the page, used to give search context


def load_vendor(vendor: str) -> dict:
    """Return vendor.json plus the full text of every page, keyed by source path."""
    vendor_dir = VENDORS_DIR / vendor
    meta = json.loads((vendor_dir / "vendor.json").read_text())
    pages = {
        f"pages/{p.name}": p.read_text(encoding="utf-8")
        for p in sorted((vendor_dir / "pages").glob("*.md"))
    }
    if not pages:
        raise FileNotFoundError(f"No pages found in {vendor_dir / 'pages'}")
    return {"meta": meta, "pages": pages}


def split_page(source: str, text: str) -> list[Passage]:
    paragraphs = []
    for para in (p.strip() for p in text.split("\n\n")):
        if not para:
            continue
        # Text copied from a browser often separates lines with single newlines, so a
        # whole list can arrive as one paragraph. Split oversized ones at line breaks.
        if len(para.split()) > MAX_WORDS:
            paragraphs.extend(line.strip() for line in para.split("\n") if line.strip())
        else:
            paragraphs.append(para)

    sections: list[list[str]] = []
    for para in paragraphs:
        if para.startswith("#") or not sections:
            sections.append([para])
        else:
            sections[-1].append(para)

    chunks: list[list[str]] = []
    current: list[str] = []
    for section in sections:
        for para in section:
            # A long section (or a page with no headings) is cut at paragraph breaks.
            if current and len(" ".join(current + [para]).split()) > MAX_WORDS:
                chunks.append(current)
                current = []
            current.append(para)
        if len(" ".join(current).split()) >= MIN_WORDS:
            chunks.append(current)
            current = []
    if current:
        chunks.append(current)

    title = paragraphs[0] if paragraphs else ""
    return [Passage(f"{source}#{i}", source, "\n\n".join(c), title) for i, c in enumerate(chunks)]


def load_passages(vendor: str) -> tuple[dict, list[Passage]]:
    """Return the loaded vendor and all its passages."""
    loaded = load_vendor(vendor)
    passages = [p for source, text in loaded["pages"].items() for p in split_page(source, text)]
    return loaded, passages
