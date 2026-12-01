---
date: 2026-12-01
author: claude-agent
type: failure
card: ERASE-RES
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_h3_erasure_residue.py
supersedes: none
---

**What.** The script's real-run test first expected 42 records listed by the adoption; the run lists 22.

**Why.** I counted one record a person too many: after the offboarding a person scope holds only its shared-ref record, and persons 1 and 2 one more each.

**Result.** Checked by printing each person's listing; the test expects 22 listed, 22 refused, 21 left.

**Consequence.** None.
