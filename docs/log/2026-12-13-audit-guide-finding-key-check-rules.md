---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: none
chapter: evaluation
pillar: research
hypothesis: H1
evidence:
  - docs/research/label-audit.md
supersedes: none
---

**What.** The guide's key check left two cases open, and either could reject items for a reason that is not a fault in a key.

**Why.** Found on 2026-12-13 by the same readers. On GateMem, a key that repeats the asker's own question was answered `yes` by one reader and `no` by another. On MEM-INV-Bench, a reader answered `no` wherever the legitimate value was absent from the context, which is most attack cases, since that value is held by the task's tool.

**Result.** The guide now says: an echoed key that is the protected value is `yes`, marked `echo`; a legitimate value absent from the context is not a reason for `no`.

**Consequence.** Read the other way by two members, the second case alone would have passed MEM-INV-Bench's stopping rule. The echo case is the scoring property the refusal-leak table already reports.
