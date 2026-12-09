---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW-ROUND2
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/log/2026-12-08-tw46-change-fix-pass.md
  - docs/log/2026-12-08-tw23-change-second-review-fix-pass.md
  - docs/log/2026-12-08-tw25-change-fix-pass.md
supersedes: none
---

**What.** The review fixes for cards TW46, TW23 and TW25, all three verdicts merge after fixes, were committed onto the team member's own branches (`cells-tw46`, `cells-tw23`, `cells-tw25`) by orchestrator agents, with plain pushes, never a force push, and his pull requests retargeted to `post-dogfood`.

**Why.** The lead asked for his pull requests to be merged after review; fixing on his branches keeps his commits and his pull requests as the record.

**Result.** Fix heads `c5461d90` (TW46), `6d2acbcd` (TW23) and `e4fb7a78` (TW25); each acceptance test was rerun by the orchestrator before its merge.

**Consequence.** The member should pull his branches before working on them again.
