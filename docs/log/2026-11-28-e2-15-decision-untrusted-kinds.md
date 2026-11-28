---
date: 2026-11-28
author: claude-agent
type: decision
card: E2.15
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/oracle.ts
supersedes: none
---

**What.** Card E2.15's "content less trusted than user" is read as the oracle's untrusted kinds, model, compaction and external, not as every kind below user.

**Why.** The oracle, ADR 0021's decision D4 and the write gate's grant rule all name those three; tool, document and import items may carry grants on a first write, so refusing them on a rewrite would make the plane disagree with its own gate.

**Result.** The refusal names the kind held; a tool or import history does not block a grant.

**Consequence.** If the lead wants every kind below user, it is one set in write.ts and one in the oracle.
