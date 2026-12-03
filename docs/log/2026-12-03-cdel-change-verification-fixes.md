---
date: 2026-12-03
author: claude-agent
type: change
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/adapters/src/letta/index.ts
  - packages/adapters/src/files/index.ts
  - packages/adapters/test/letta/conditional-delete.test.ts
  - packages/adapters/test/files/conditional-delete.test.ts
  - packages/core/test/unit/plane/conditional-purge.test.ts
  - docs/decisions/XXXX-conditional-delete.md
supersedes: none
---

**What.** The verification's findings V-2 to V-7, fixed.

**Why.** Letta answered "deleted" for a file recreated after git's commit returned; the files store's gone mark was untested and a failed removal of it made the delete throw; the unmatched event's digest guard was untested; two document counts were stale; a two-name tombstone's effect on a lockless deletion was unnamed.

**Result.** Letta now reads the working tree after the commit and answers "changed", committing the index line back; the files store has a seam after the gone mark, a test of a stop there, and catches the removal's failure. Mutations killed: no working-tree check, no gone mark, the removal uncaught, the digest guard removed. ADR XXXX and ADR 0013 now say six broken adapters and name V-7's case.

**Consequence.** None.
