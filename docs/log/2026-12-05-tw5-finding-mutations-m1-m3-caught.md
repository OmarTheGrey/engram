---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW5
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - "make test-invariants"
supersedes: none
---

**What.** The review's three mutations that survived the delegation invariant, each applied locally after the fix pass, then restored.

**Why.** Each named a gap in what the property judged.

**Result.** At SQLite seed -1691892064 each now fails. M1 (`liveGrants` admits an expired grant for a model reader, `policy/evaluate.ts`): path 21:6:5:5:6:8:7:11:12:10:10:10:10:6:6:6:6:6:6, shrunk to Sam sharing an item with Dana for a day, ten days passing, the agent's read; Postgres too. M2 (the supersede route classed `authority`): path 276:0:2:0:0:1:4:4:8:10:13:15:14:15:15:9:9:9:9, a delegate key's close of Dana's granted item lands, which the model's content actor may not write; Postgres and the route-table test too. M3 (`engram/grant/owner` without its membership half, `policy/grants.ts`): path 155:4:1:2:5:5:8:9:10:12:9:9:8:10:11:10:11:13:14:16:16:16:16:16:16:16:16, a narrow session's delegate key removes a grant on a role item.

**Consequence.** None.
