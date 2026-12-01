---
date: 2026-12-01
author: claude-agent
type: finding
card: RD2
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/plane/adopt.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** Three existence answers this card leaves: the refusals decided again at the commit under the lock keep `engram/write/erased` and name the erasure; adoption refuses a record under an erased or swept id with `engram/adopt/erased`; a write naming an erased id in its lineage is refused to a non-member, while one naming a held id it may not read lands.

**Why.** The first is a race window the Quint model's trace replay checks rule by rule; the second reaches only a store's owner adopting its own records; the third is the held-id answer's kind.

**Result.** Backlog rows under "Follow-ups from card RD2".

**Consequence.** A later card on erasure or ids takes them.
