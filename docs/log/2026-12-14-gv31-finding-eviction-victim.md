---
date: 2026-12-14
author: claude-orchestrator
type: finding
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/core/src/plane/write.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** A landing write answers the evictions its budget check caused with each victim's `item_id`. A writer that may write to a scope but not read it (a team-level asker and a role scope its read matrix row denies) is told the id of an item it was never shown: L1 evicted the shared item, L2 one of the hidden items.

**Why.** The eviction event's reason was already worded for such a writer (P4-4), but its `item_id` is the victim's.

**Result.** Declared as `write retention[].item_id`, answered null under the option; the eviction itself and its count stay. Without the option the bytes are as before. Under the registered presets the case needs a strict role-level writer in a person scope it belongs to, and a budget reached.

**Consequence.** Core could null the id for such a writer always; that changes registered answers in principle, so it is left to a later card.
