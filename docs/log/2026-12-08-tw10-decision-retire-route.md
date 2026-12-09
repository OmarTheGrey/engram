---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW10
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ui/src/data.ts
  - packages/view/src/twin.ts
  - packages/ui/test/twin-profile.test.ts
supersedes: none
---

**What.** A retire is two calls: the item read by its id as the viewer (`POST /read/{itemId}`), then its next version, retired, written through `POST /items`, which the write gate decides.

**Why.** The card says a retire is `POST /items` with the item retired, as `engram write` does, and adds no route. The profile entry lacks the item's provenance, grants and confidence.

**Result.** One write event, after one read. The write gate does not refuse a version that moved since the screen read it (it refuses only a version below the stored one), so since the review fix pass both screens refuse a retire when the read's version is not the one shown (`retireOf`), before any write.

**Consequence.** A route that retires by id would make this one call; no card asks for it.
