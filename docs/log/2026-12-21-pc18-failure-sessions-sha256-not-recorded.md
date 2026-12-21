---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: H1
evidence:
  - research/scripts/h1_table.py
  - research/scripts/h2_table.py
  - research/tests/test_analysis.py
  - research/tests/test_h2_coprimary.py
supersedes: none
---

**What.** The thesis H1 table and H2's table named their sessions file but did not record its sha256, while the H4 and E8 tables did. A result could not show which converted rows it was computed from.

**Why.** The two scripts kept the confirmatory table's `sessions` field and nothing more; the H4 and E8 scripts, written later, record each sessions file with its hash.

**Result.** Both now record `sessions_file`, the path and its sha256, as H4 and E8 do; the confirmatory table is unchanged. Two tests, failing on the old code.

**Consequence.** Every thesis table ties its numbers to the exact rows it read.
