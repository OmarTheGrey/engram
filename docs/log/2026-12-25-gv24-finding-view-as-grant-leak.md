---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV24
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/view-as.ts
  - packages/core/test/unit/plane/view-as.test.ts
  - packages/core/test/property/view-as.test.ts
  - docs/decisions/0047-by-id-read-and-scope-list.md
supersedes: none
---

**What.** The first build of view as leaked a grant: describing a colleague with no memberships, a viewer saw a row for an item that colleague reached only through a grant.

**Why.** Who an item is granted to is its owner's to know (ADR 0047). The intersection rule covers which items are read, not why the other actor reaches them, and the noninterference kit does not vary grants on items the asker reads.

**Result.** A failing test first, then a property (it fails with the rule taken out); now a row admitted by a grant is shown to the item's owner alone, and dropped before the cap, so its slot says nothing either. Every surface states the limit on every answer.

**Consequence.** Card GV31's kit could add a hidden grant on a readable item.
