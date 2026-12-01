---
date: 2026-12-01
author: claude-agent
type: finding
card: RD2
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/backlog.md
  - docs/decisions/0007-write-gate-and-source-isolation.md
  - docs/decisions/0010-retention-retires.md
  - specs/commit.qnt
supersedes: none
---

**What.** The independent review of RD2 (no blockers, three should-fix, six notes) and what stays open.

**Why.** Each item is a fix or a recorded limit.

**Result.** RD2-1: a lineage naming an erased id still answers differently from a held or never-held one; not contained (allowing it lands erased-traced content, refusing every unreadable lineage changes registered writes), so a backlog row, with the claims in architecture.md, ADR 0007's amendment, the card and the held-id decision qualified. RD2-9 joins that row. RD2-5 and RD2-8: the Quint comments and ADR 0010 now name the membership rule for a non-member. RD2-6: the register lists E8.16's revised measurement entry beside RD2's, since a `supersedes` holds one path; left. `make tui-screens` also rewrites 7 other screens stale since earlier cards; only the explain shot is committed, the rest left to card TUI-W.

**Consequence.** Nothing else open from the review.
