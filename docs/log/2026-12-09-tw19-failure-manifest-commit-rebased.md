---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/tests/test_research_scripts.py
supersedes: none
---

**What.** The final gate's `uv run pytest research/tests -q` failed one test: the erasure residue rows' MANIFEST commit cell named 2cbd7c8c, a commit the last rebase rewrote, so HEAD no longer contained it.

**Why.** The cells were set before the rebase over card TW17 and not rewritten after; the leakage row was, since its fix pass moved it.

**Result.** Both cells now name 07ecaf3c, the rebased commit holding those results (their sha256 unchanged, rerun by their scripts in this pass); register, page and ledger regenerated; the test passes.

**Consequence.** After a rebase, every MANIFEST cell this branch set is checked against the history, not only the ones that moved.
