---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/log/2026-12-23-gv4-change-review-fixes.md
  - docs/log/2026-12-23-gv40-measurement-leakage.md
  - docs/research/claims.md
supersedes: none
---

**What.** Card GV4's review-fixes entry cited PR.md, never committed, and card GV40's leakage measurement said the claims ledger was regenerated, when it was checked and unchanged.

**Why.** Card GV4's final review, point 5; card GV40's final review, point 6.

**Result.** Each is corrected by a new entry superseding it, as the documentation convention's rule 5 asks: 2026-12-23-gv4-change-review-fixes-corrected.md and 2026-12-23-gv40-measurement-leakage-corrected.md; `make claims-ledger CHECK=1` exits 0 on this branch.

**Consequence.** The originals drop out of every draft.
