"""The archived work-management vendors (archive/2026-10-work-management), used as test fixtures.

Their real pages are good fixtures for the quote check and the step rules, so tests point the
vendor folder at the archive while they run. Nothing outside tests reads the archive.
"""

from contextlib import ExitStack
from unittest.mock import patch

from src.simulate import ROOT

ARCHIVE = ROOT / "archive" / "2026-10-work-management"
VENDORS = ARCHIVE / "vendors"
RUNS = ARCHIVE / "runs"

_stack: ExitStack | None = None


def start() -> None:
    """Point src.ingest and src.rulebook at the archived vendor folders (call in setUpModule)."""
    global _stack
    _stack = ExitStack()
    for target in ("src.ingest.VENDORS_DIR", "src.rulebook.VENDORS_DIR"):
        _stack.enter_context(patch(target, VENDORS))


def stop() -> None:
    """Undo start() (call in tearDownModule)."""
    global _stack
    if _stack:
        _stack.close()
        _stack = None
