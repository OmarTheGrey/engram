---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - research/scripts/consolidate_log.py
  - research/tests/test_consolidate.py
  - docs/log/2026-12-09-tw18-change-fold-into-tw62.md
supersedes: none
---

**What.** The fold's change entry named two superseded entries as a list, and `research/tests/test_consolidate.py` failed: `supersedes` takes one entry or none, which `make lint-docs` does not check.

**Why.** The convention lets an entry supersede one other.

**Result.** The fold's change entry supersedes the seam decision; a new decision entry, restating the delegated acts as ADR 0071's person acts, supersedes the other.

**Consequence.** One superseded entry per new entry.
