---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/EventTable.tsx
  - test/e2e/log-pages.e2e.test.ts
supersedes: none
---

**What.** On the console's log page, asking for the newest events first after scrolling down showed the middle of the new page and at once asked the server for another.

**Why.** The page kept its place in the list while the server gave it another list.

**Result.** Found by the first run of the page in a browser, which no test of the table alone would have shown. A new order or filter that the server answers now begins at its first row.

**Consequence.** The browser test scrolls first and orders after.
