---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW14
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - test/e2e/disclosures.e2e.test.ts
  - packages/core/src/plane/twin.ts
supersedes: none
---

**What.** On the fake store a twin ask whose question keeps a word the item lacks ("How many approvals does a hotfix need?" against "Hotfixes need two approvals from the release managers.") is refused: the store's search asks for every term, and "many" and the singular "hotfix" match nothing.

**Why.** The e2e test's first draft expected Lee's ask to be given the role note, and it was refused instead.

**Result.** The question became "Do hotfixes need approvals?", whose words all occur. ADR 0068 decision 6 already records that a store's search may ask for all of a question's terms; this is that residue as a user meets it.

**Consequence.** Nothing for this card; a demo script should phrase questions in the item's own words.
