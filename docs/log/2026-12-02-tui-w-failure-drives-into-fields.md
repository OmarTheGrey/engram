---
date: 2026-12-02
author: claude-agent
type: failure
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/reach.test.ts
supersedes: none
---

**What.** Three of the reach test's first drives pressed a screen's key while a text field had the focus: `n` on the item page, `n` on the keys screen and `x` on the approval queue each typed a letter instead.

**Why.** On those screens a printable key types into the focused field; the item page also needs its read answered and a store folder before its panes take keys.

**Result.** Fixed in the test: the item page is read first (a store folder given, its read confirmation answered), the keys screen tabs off its field, the queue presses its Reject button.

**Consequence.** None for the code; the hints already say `n why not` only once the page is read.
