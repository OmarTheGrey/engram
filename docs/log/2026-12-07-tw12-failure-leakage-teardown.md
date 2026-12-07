---
date: 2026-12-07
author: claude-orchestrator
type: failure
card: TW12
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/scripts/leakage.py
  - research/results/h1-leakage.json
supersedes: none
---

**What.** The first rerun of `h1-leakage` in card TW12's review fix pass wrote `suite_passed: false` (sha256 0d4ffec7...), every count unchanged.

**Why.** All 66 tests of the suite's last run passed, but vitest exited non-zero on `EBUSY` removing the embedded Postgres data folder at teardown, a Windows lock while three other builders ran suites; the script records the suite's exit code.

**Result.** Rerun alone, the row is byte for byte the committed one: sha256 1d695a56..., `suite_passed: true`, no `EBUSY`.

**Consequence.** A moved `suite_passed` with unchanged counts is rerun before it is recorded.
