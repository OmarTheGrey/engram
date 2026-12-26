---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/EventTable.tsx
  - packages/ui/src/console/Shell.tsx
  - test/e2e/govern-recheck.e2e.test.ts
supersedes: none
---

**What.** Two keyboard faults were left. Every row of the event table was a stop of the Tab key, so a long log trapped it. Below 900 px Escape did not close the menu, and choosing a page dropped the focus to the body.

**Why.** The first round gave the new table one stop and the arrow keys, and only virtualised the older one. The menu was new and was tested with the mouse alone.

**Result.** The event table is one stop, walked by the arrow keys, Home and End. Escape closes the menu and gives the focus back; a page chosen from it, or from the palette, takes the focus at its heading.

**Consequence.** Both tables are walked the same way; card GV24b's take it too.
