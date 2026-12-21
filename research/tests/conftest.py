"""Shared fixtures of the research tests.

The thesis table scripts run as `python -P research/scripts/<x>.py` (card PC18's fourth pass),
and the freeze refuses to run in a process without `sys.flags.safe_path`. The test process is
started by pytest without it, so every test sees the flag reader `analysis.freeze._safe_path`
report it set; the tests of the refusal set it back, and research/tests/test_freeze.py runs the
scripts themselves under `-P` in subprocesses, as the Makefile does.
"""

from __future__ import annotations

import pytest


@pytest.fixture(autouse=True)
def _freeze_sees_safe_path(monkeypatch: pytest.MonkeyPatch) -> None:
    import analysis.freeze

    monkeypatch.setattr(analysis.freeze, "_safe_path", lambda: True, raising=False)
