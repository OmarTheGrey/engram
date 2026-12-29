---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV72
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/test/unit/plane/wide-ids.test.ts
supersedes: none
---

**What.** On Postgres a guard that named in its audience a person whose id holds an emoji or a rare Han character failed, and so did that person's own reads once the log held a withhold.

**Why.** A grant may name someone by a prefix, so each prefix of an id is sought. They were cut at each code unit, and one ended inside the character.

**Result.** Found by reading, then reproduced: all four such ids failed, and one with a combining mark did not. Prefixes are now of whole characters; plain ids keep exactly those they had.

**Consequence.** This was an ordinary user's case and no hostile one. Reads, guards, audiences, view as and grants to a pattern are tested with such ids on both backends.
