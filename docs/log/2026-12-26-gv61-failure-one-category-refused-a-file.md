---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV61
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV11.md
  - docs/tasks/GV54.md
supersedes: none
---

**What.** Card GV64, the owner's rule for labels, did not merge. Its last review, at 2c3f7c411, found two defects. A store file refused for its label was told once, then counted as already in the log. And the refusal advised stating no label; following it, a private note landed as `general` and a new reader read it.

**Why.** One category had to stand for several demands. Where none could, the code refused, and any advice short of naming the right category lost one.

**Result.** The rest of the rule held against every probe. Card GV11 takes it with its tests, its property and the review's scenarios, a replacement listed before its source among them. The branch stays. The first defect is in merged code for every refused file: card GV54.

**Consequence.** Until card GV11, anyone who may update an item may state a lower label, and a replacement takes none.
