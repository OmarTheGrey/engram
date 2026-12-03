---
date: 2026-12-03
author: claude-agent
type: change
card: E8.10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/diff.ts
  - packages/core/src/replay.ts
  - packages/core/test/unit/diff.test.ts
  - packages/core/test/replay/snapshots.test.ts
  - packages/core/test/property/diff.test.ts
supersedes: none
---

**What.** Core's `scopeDiff`: the items of one scope a member could read at two points of the log, each a seq or a time, and the added, removed and changed ones between them, with each removal's or addition's cause and a changed item's differing fields; `snapshotsAt` folds the log once for both points with `itemsAt`'s projection rule.

**Why.** Card E8.10's diff view needs the scope as it stood at an earlier point; logic stays in core (AGENTS.md rule 1).

**Result.** 15 unit tests (a known history; an erased item's redacted copies; validity windows ending and beginning between the points; an item readable at neither point in no count; refusal alike), 3 replay tests (`itemsAt` at every seq; a backdated event), and a property over generated histories. Eight mutants killed, listed in the PR.

**Consequence.** The server's `POST /diff` only calls it.
