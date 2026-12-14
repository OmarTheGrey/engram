---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - docs/decisions/0047-by-id-read-and-scope-list.md
  - packages/core/src/plane/write.ts
supersedes: none
---
**What.** The reason given for the kept write under a held id said an asker learns of such an id only by guessing.

**Why.** It is wrong: an id reaches an asker by a grant later withheld, revoked or ended, by lineage, by a subject access export's derived list, by an eviction or a plan naming it; the gate then says the item exists (engram/write/membership) or its owner was erased (engram/write/erased).

**Result.** `disclosure.ts` and ADR 0047's amendment now call it an existence oracle on ids, say how an id is learnt and what it reveals. The two refusals were not made alike: their rules differ, and a rule is the decision's record (AGENTS.md rule 3), so unifying them would move what the log records.

**Consequence.** A later card may decide that an erased id's refusal can share the membership rule.
