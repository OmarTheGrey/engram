---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW9
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/twin-interview.test.ts
  - "make lint"
supersedes: none
---

**What.** Two lines of card TW9's acceptance test changed after its first commit: a cast of an optional chain written as `(x as T | undefined)?.key` instead of `(x as T).key`.

**Why.** `make lint` (biome, `noUnsafeOptionalChaining`) refused the first form; the acceptance test is the card's own, written first on this branch.

**Result.** What the two lines assert is unchanged: the key of the one write after a skip, and the value of the re-answer. The test passes, and biome passes on it.

**Consequence.** None.
