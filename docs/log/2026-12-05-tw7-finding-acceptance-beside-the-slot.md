---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW7
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/src/policy/promotion.ts
  - docs/tasks/TW8.md
  - docs/tasks/TW9.md
supersedes: none
---

**What.** Three paths still put a second value beside a slot's open fact: the owner accepting a waiting update by promotion (card E9.9), a plain write (`--keep-both`, `POST /items`), and card TW9's interview, which re-answers by a new version of the same item.

**Why.** Only the keyed write applies the slot rule, and the card leaves `Plane.write` and `Plane.promote` unchanged.

**Result.** The property covers keyed writes. A later keyed write by the person heals a crowded slot: each overlapping fact is weighed alone and closed. An update proposal names in its lineage what it replaces, so after an acceptance `engram supersede <id> --accept` closes it.

**Consequence.** For card TW8: confirming a proposal should call `writeFact` with the proposal's value. For card TW9: an interview answer should be one `writeFact` call with no id, not a rewrite. For card TW10: correct through `POST /twin/facts`.
