---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/style.css
  - packages/ui/src/App.tsx
  - test/e2e/govern.e2e.test.ts
supersedes: none
---

**What.** The shell's first build passed lint, types and every unit test, and was unusable: the sidebar lay at the bottom right and the pages were squeezed into its column.

**Why.** The inspector's stylesheet placed every `aside` in its workspace grid. Only a look at the page in Chromium showed it. The same look found an empty viewer form under a credential, a palette matching almost every page, and "0.0% held" beside three held writes.

**Result.** The old rule is scoped to the workspace page. The browser test asserts the sidebar's place beside the page and that nothing scrolls sideways in a narrow window.

**Consequence.** `make console-screens` photographs every page, so the look is repeatable. Its first full set found the earlier pages' own faults: a question box over its neighbour, boxes to tick above their words, a class name shared with the queue's state column.
