---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV24
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/view-as.ts
  - packages/core/test/unit/plane/view-as.test.ts
supersedes: none
---

**What.** View as shows only the intersection with the viewer's own read, so it reveals nothing a viewer could not read: the viewer's read is recorded, naming the actor viewed, then that actor's guard is decided over the viewer's returned ids as candidates, recorded nowhere.

**Why.** The card said two guards intersected. The viewed actor's own top k would leak: how many of its slots go to items the viewer may not see tells how many such items outrank the rest.

**Result.** The answer is the same with and without hidden items (a test). An item is shown here that the actor's own guard might rank below its cap.

**Consequence.** At most the viewer's first 200 items are asked about; a self-asserted viewer is refused (403).
