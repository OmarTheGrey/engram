---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0034-grant-change-is-the-owners-governed-write.md
  - docs/decisions/0047-by-id-read-and-scope-list.md
  - packages/core/src/plane/disclosures.ts
supersedes: none
---

**What.** ADR 0034 (decision 9) and ADR 0047 (decision 4) amended: the owner is shown each read through a grant and each ask of her twin; the timeline is unchanged.

**Why.** The card left three choices to the amendments. Membership reads are not shown: a co-member reads a shared scope as of right, and showing it would let colleagues watch each other; an ask is addressed to the person, so it is shown whole. After a handover a read stays the record of the owner when it was made, while she owns the item, so the successor, who granted nothing then, never sees it. The question stays absent.

**Result.** Only the owner, from her own person context (her agent too), sees the record; one item's record answers alike for a hidden and a never-held id.

**Consequence.** Consistency rows G35, R12, I13 and S22.
