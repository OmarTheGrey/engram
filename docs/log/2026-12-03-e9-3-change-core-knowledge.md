---
date: 2026-12-03
author: claude-agent
type: change
card: E9.3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/knowledge.ts
  - packages/core/test/unit/plane/knowledge.test.ts
  - make test-one T=packages/core/test/unit/plane/knowledge.test.ts
supersedes: none
---

**What.** Core gains `listSources`, `sourceLineage`, `listConflicts` and `resolveConflict` (`packages/core/src/plane/knowledge.ts`), each a projection over the log or one governed write.

**Why.** The Knowledge screens need a source's lineage and a conflict's resolution, and logic lives in core (AGENTS.md rule 1).

**Result.** 16 unit tests pass on the real Plane over the fake adapter with a scripted contradiction judge: sources and lineage for a member, a grantee and a stranger; own reads only; withheld items absent; the supersede close, its stale deny, and every refusal before the log is touched. Seven mutants were killed (M1 to M7, the reads filter M3 only after a test of `lineageOf` on the raw log was added).

**Consequence.** The server serves them on four routes.
