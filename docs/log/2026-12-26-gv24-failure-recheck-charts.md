---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/view/src/govern.ts
  - packages/ui/src/console/charts.tsx
  - packages/ui/test/charts.test.ts
  - test/e2e/govern-recheck.e2e.test.ts
supersedes: none
---

**What.** Two charts misled. With no guard above 30 ms, the 50 ms limit was drawn at the 30 ms edge. At 360 px three rules of one policy all read fixture.govern/w, cut before the part that tells them apart.

**Why.** The histogram's axis ended at the last bucket that held a guard, and a limit beyond it was drawn at that end. A name was cut to one line, and the rules of a policy share their front.

**Result.** The axis reaches every limit it marks, at each end. A name is read whole, breaking after a slash first. An axis over a count has whole numbers only.

**Consequence.** The marker's place is tested against the bucket that ends at its limit, not against the label alone.
