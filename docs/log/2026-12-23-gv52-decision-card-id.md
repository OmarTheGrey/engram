---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV52.md
supersedes: none
---

**What.** This card, the follow-ups of round 4, was built as GV51 and is renamed GV52: its card file, its log entries, their links and every mention its own diff added. The branch and worktree keep the name `gv51-round4`.

**Why.** Card GV50 merged into post-dogfood the same day (#357, d3d597c98) with its own stub, docs/tasks/GV51.md, for its two deferred items. That stub was on the base first, so it keeps the id; post-dogfood held no GV52 card or mention, so this card takes GV52. Test seeds and temporary folder prefixes spelt `gv51` are left as they are, since they name no card.

**Result.** In this branch's diff, GV51 names only GV50's stub, in this entry.

**Consequence.** The rebase onto post-dogfood takes the stub as it stands; this card's references read GV52.
