---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW3
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0034-grant-change-is-the-owners-governed-write.md
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - docs/log/2026-12-05-tw1-finding-grant-on-candidate.md
supersedes: none
---

**What.** A grant change that adds a live grant to a candidate in its owner's own person scope is refused under `engram/grant/candidate`, under every policy; decided by the orchestrating session under the lead's instruction of 2026-12-03 and words of 2026-12-05.

**Why.** The owner's acceptance keeps the item's grants, so a grant made before it released the item to its grantee the moment it was accepted, with no grant decision then.

**Result.** Option A of card TW3, scoped to the scope ADR 0049's acceptance activates, every class. Rejected: option A for every candidate, which breaks the Knowledge flow's grants on team candidates (card E9.17); option B, allowing the grant and naming it in the acceptance's plan, which changes every acceptance surface and the owner-person reason (review E99B-2) and keeps a grant chosen before acceptance. Removals stay allowed.

**Consequence.** ADRs 0034 and 0049 amended; consistency row G19.
