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

**What.** A retire from the screen is two calls: the item read by its id as the viewer (`POST /read/{itemId}`, one read event), then its next version written with status retired through `POST /items`, which the write gate decides. `retiredVersion` assembles it: the item as returned, the version one higher, no store reference.

**Why.** The card says a retire is `POST /items` with the item retired, as `engram write` does, and adds no route. The profile entry carries the id, version and value, not the item's provenance, grants or confidence, so writing from it alone would change fields the person never asked to change.

**Result.** A retire appends one write event; the read before it is a read. A version that moved between the two is the write gate's to refuse.

**Consequence.** A route that retires by id would make this one call; no card asks for it.
