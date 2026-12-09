---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/disclosures.ts
  - packages/core/test/unit/plane/disclosures.test.ts
supersedes: none
---

**What.** Each item in the record is shown as it stood when read (version, scope, class, content, from the projection rule replayed over the log), with the grant as it stood then, whether that grant holds now (held, ended, removed), and the items of one read listed by id.

**Why.** "What was told" is the version read, not today's text; the owner may read her own content, so showing it hides nothing from anyone. Whether the grant still holds is what the owner acts on (revoke). Listing by id rather than by rank keeps even the read's order of the owner's items out of the record, which the card forbids showing.

**Result.** The unit test pins the item's fields, the removed and ended states, and the absence of score, rank, counts and the read's other items.

**Consequence.** The inspector offers the grant's removal from the item's page.
