---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/disclosures.ts
  - packages/core/test/property/whole-log-answers.test.ts
supersedes: none
---

**What.** A twin's answer disappeared from its owner's record of what was told to whom once a finding on the answer's own record was resolved.

**Why.** The answers were found by the reference the record holds now. Resolving a finding of missing provenance sets another reference. An answer whose record moved to a team would have been lost the same way.

**Result.** They are found by the events that wrote them, of every record the owner owns now, wherever it lies. The generated logs write a later version of such a record with each of fourteen fields changed, and the owner's record stays equal to the code before.

**Consequence.** A record of disclosures is read from what was written, never from what something has become.
