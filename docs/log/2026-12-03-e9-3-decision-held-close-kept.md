---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.3
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0058-knowledge-lineage-and-conflicts.md
  - packages/view/src/knowledge.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** Review finding E9.3-2, decided by the orchestrating session under the lead's instruction of 2026-12-03: core's behaviour is kept, so a held close takes the earlier item out of every member's reads at once.

**Why.** It is the Knowledge profile's general review semantics, not this card's; the fix is to say so exactly.

**Result.** ADR 0058's Consequences state it, with no claim that the item returns; the confirmation says it leaves everyone's reads now and, where its scope requires review, the close waits for a reviewer and an approval keeps it closed. A backlog row records the early effect and the `engram/approval/off` refusal for a later card.

**Consequence.** None in code.
