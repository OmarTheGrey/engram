---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV52.md
  - packages/cli/src/tools/local.ts
supersedes: none
---

**What.** Card GV18 merged into post-dogfood while this card was built (#355, squash 53f05937d; its MANIFEST follow-up #356, head 99c16f83f), taking migration 18. The branch's two commits rebased onto it without a conflict, and the coordinating session asked that GV18's points (1), (3), (4) and (5) join the triage as fixed now.

**Why.** GV18's four points had been listed as left while it was unmerged.

**Result.** All four fixed after the rebase, and every gate rerun on the rebased head. This card adds no migration: the next free id stays 19. GV18's new label sealing in packages/core/src/log/segment.ts was left alone, as asked, while its own check runs.

**Consequence.** None beyond the gates.
