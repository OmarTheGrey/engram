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

**Why.** The card asked three choices of the amendments. Membership reads: not shown, since a co-member reads a shared scope as of right and showing it would let colleagues watch each other; an ask is addressed to the person, so it is shown whole. Handover: a read is the record of the owner when it was made, while she still owns the item, so a pre-handover read leaves with the leaver and the successor, who granted nothing then, never sees it. The question stays absent from the log and the record.

**Result.** Only the owner, from her own person context (her agent under her id too), sees the record; anyone else gets one fixed answer, and one item's record answers alike for a hidden and a never-held id.

**Consequence.** Consistency rows G35, R12, I13 and S22.
