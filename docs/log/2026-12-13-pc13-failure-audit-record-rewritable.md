---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: PC13
chapter: implementation
pillar: research
hypothesis: H1
evidence:
  - research/scripts/label_audit_sample.py
  - research/tests/test_label_audit.py
supersedes: none
---

**What.** The audit's record of sheet kinds, `readers.json`, could be deleted and declared again under another kind, and the report then said "recorded with the sheets" either way.

**Why.** It was one rewritten file with no history.

**Result.** A relabelled sheet left no trace but git's.

**Consequence.** `readers.jsonl` is append-only, one line a declaration with its time, the sheet's sha256 and the kind; the report prints each member's history and flags a relabelled sheet; with no record it says the kinds come from the config alone.
