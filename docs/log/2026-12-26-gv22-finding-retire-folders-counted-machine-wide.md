---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/twin.test.ts
  - packages/cli/src/tui/screens/twin.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** `twin.test.ts` checks that the screen leaves no retire folder behind by listing every `engram-tui-retire-*` folder in the shared temp folder before and after.

**Why.** Its stale retire test failed once beside a test over its 30-second limit, its message not kept.

**Result.** In a temp folder of its own, that test alone passes, and fails on the list when another process makes such a folder meanwhile. With nothing else running, it also fails when the file's first test passes its limit (3 seconds, on the command line) and goes on to retire; at 4 and 5 seconds it passes. So either cause suffices. Which one failed the run is not known: a folder left at that minute shows a retire cut short, not whose.

**Consequence.** Card GV54, item 14. Two worktrees running this file can fail each other.
