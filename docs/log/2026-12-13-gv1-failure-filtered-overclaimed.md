---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
supersedes: none
---

**What.** `GuardResult`'s comment said `items`, `explanations` and `filtered` "depend only on what the asker can reach" without saying what `filtered` counts; the reviewer saw it move from 0 to 1 with an item in the asker's reach that was outside its validity window.

**Why.** The comment was carried over from the read's decision D5 without restating the count.

**Result.** The comment and the route's documentation now say exactly what `filtered` counts (finding 2); cards GV10 and GV31 carry a line.

**Consequence.** None beyond the fix.
