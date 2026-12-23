---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/log/2026-12-23-gv4-change-review-fixes.md
  - docs/log/2026-12-23-gv40-measurement-leakage.md
  - docs/research/claims.md
supersedes: none
---

**What.** Two entries corrected, since entries are not rewritten. Card GV4's review-fixes entry cites PR.md, which is never committed: the evidence is the entry's own tests and the merge commit 0218c55aa (#347). Card GV40's measurement entry should have said the claims ledger was checked and found unchanged, not regenerated: on this branch `make claims-ledger CHECK=1` exits 0, so the ledger stands as GV40 left it.

**Why.** Card GV4's final review, point 5; card GV40's final review, point 6.

**Result.** Recorded here.

**Consequence.** An entry cites committed files and commits only.
