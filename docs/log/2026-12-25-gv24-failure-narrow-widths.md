---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/console.css
  - packages/ui/src/console/Shell.tsx
  - test/e2e/govern-review.e2e.test.ts
supersedes: none
---

**What.** Below 900 px the sidebar filled the whole first screen, and the Workspace and the approval queue were wider than a 360 px window.

**Why.** The sidebar kept its full height when it moved to the top, and a grid column of 1fr grows to its widest table. The earlier browser test tried 420 px and three pages.

**Result.** The pages are behind a menu button there. Every page fits 360 and 768 px, its title in the first half of the screen. Where a table's frame is narrow a row becomes a few lines, its reason across the width, and a chart is drawn at the width it has.

**Consequence.** The test covers every page in the sidebar, so a new page is held to it by being added.
