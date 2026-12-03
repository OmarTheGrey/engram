---
date: 2026-12-03
author: claude-agent
type: decision
card: CDEL
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
supersedes: none
---

**What.** With `deleteIf` the purge does not read the record again, and the write-back after a delete stays on both paths.

**Why.** The conditional delete compares the store's record with the one the refusal judged, which is the re-read's job, in one step; a re-read would add a store call and nothing else. The write-back guards a case the conditional delete does not: a record edited, adopted by another handle, then edited back to the refused bytes before the delete.

**Result.** The trace replay maps one store call (the conditional delete) to the purge's step, as it mapped the delete; the 226 replay tests pass on the committed traces.

**Consequence.** A store without the method keeps ERASE-RES's path unchanged.
