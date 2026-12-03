---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.10
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/App.tsx
  - test/e2e/scope-diff.e2e.test.ts
supersedes: none
---

**What.** Review finding E8.10-6: the inspector skips its lanes read while on `#/diff`, rather than rewording the test's comment.

**Why.** The diff screen shows no lanes, so the read recorded something the viewer never saw, and the screen says comparing records nothing. The approval queue's screen does the same read; it is card E8.8's and is left as it is, to keep this card's change to `App.tsx` to one condition.

**Result.** A Playwright test opens `#/diff` directly and finds the log's length unchanged; it fails with the gate removed.

**Consequence.** Returning to the workspace from `#/diff` reads the lanes once more.
