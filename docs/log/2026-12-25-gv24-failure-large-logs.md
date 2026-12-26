---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/console/DataTable.tsx
  - packages/view/src/govern.ts
  - packages/ui/src/console/Boundary.tsx
  - test/e2e/govern-review.e2e.test.ts
supersedes: none
---

**What.** The console could not hold a large log. The decisions table drew every row, 5,000 of a 20,000 event log, and the time series threw once a log had more events than a call takes arguments, which blanked the whole page.

**Why.** The fixture has a few hundred events. The minimum and maximum were taken by spreading every time into one call, and nothing caught a page that failed to draw.

**Result.** A table of more than a hundred rows draws those in view, every row still reached by the keyboard. The series is a loop, tested at 200,000 times. A page that fails to draw says so inside the shell.

**Consequence.** The browser test holds 20,000 events on three pages.
