---
date: 2026-12-03
author: claude-agent
type: change
card: E8.7
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
  - packages/core/test/unit/plane/findings.test.ts
  - make test-one T=packages/core/test/unit/plane/findings.test.ts
supersedes: none
---

**What.** Core gains `findingsOf` (lint findings and their state from the log), `openFindings` and `listFindings` (what one viewer is shown) and `resolveFinding` (an action written as the item's next version through Plane.write).

**Why.** Card E8.7 needs open findings and resolve actions, and logic belongs in core (AGENTS.md rule 1).

**Result.** 15 tests pass: the projection on synthetic events (open, answered by each of five ops, restated, untouched by a deny, an ask, a gate event or a read, a redacted reason), and on the real plane each action, a gate deny that leaves a finding open, visibility by membership, an unreadable item shown by id, and refusals. Mutants killed: dropping the visibility filter fails 2 tests; removing `write` from the answering ops fails 7.

**Consequence.** The server and the inspector call it.
