"""Keyword search over the page pieces (BM25). No model calls."""

from __future__ import annotations

import re

from rank_bm25 import BM25Okapi

from src.ingest import Passage

STOPWORDS = set(
    "a an and are as at be by can do does for from how i in is it of on or our the this to we "
    "what where which who will with you your".split()
)


SUFFIXES = ("ations", "ation", "ates", "ated", "ate", "ions", "ion", "ings", "ing", "ed", "es", "s")


def _stem(word: str) -> str:
    # Crude suffix stripping so "priced"/"pricing"/"price" and "integration"/"integrate" match.
    for suffix in SUFFIXES:
        if word.endswith(suffix) and len(word) - len(suffix) >= 4:
            word = word[: -len(suffix)]
            break
    if word.endswith("e") and len(word) > 4:
        word = word[:-1]
    return word


def tokenize(text: str) -> list[str]:
    return [_stem(w) for w in re.findall(r"[a-z0-9]+(?:\.[0-9]+)?", text.lower()) if w not in STOPWORDS]


def _is_button(line: str) -> bool:
    # Call-to-action text ("Learn more", "Read documentation", "Sign upPurchase now")
    # repeats across sections and drowns out real content in keyword ranking.
    return len(line.split()) <= 3 and not re.search(r"\d", line) and not line.startswith("#")


def index_text(p: Passage) -> str:
    """What gets searched: the page title plus the passage, minus button text."""
    lines = [line for line in p.text.split("\n\n") if not _is_button(line)]
    return p.page_title + "\n\n" + "\n\n".join(lines)


class Retriever:
    def __init__(self, passages: list[Passage]):
        self.passages = passages
        self.bm25 = BM25Okapi([tokenize(index_text(p)) for p in passages])

    def top(self, query: str, k: int = 3) -> list[Passage]:
        scores = self.bm25.get_scores(tokenize(query))
        ranked = sorted(range(len(self.passages)), key=lambda i: scores[i], reverse=True)
        return [self.passages[i] for i in ranked[:k]]
