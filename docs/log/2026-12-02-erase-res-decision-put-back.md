---
date: 2026-12-02
author: claude-agent
type: decision
card: ERASE-RES
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
supersedes: none
---

**What.** The window between the purge's last check and its delete is closed by a write-back, not by a conditional delete: after the delete, if the log holds a change to the item since the check and the projection holds it active at that ref, the projected version is written back.

**Why.** The adapter contract has no compare-and-delete, and adding one would change every adapter and the conformance suite. Settle's put-back (plane/commit.ts) is the plane's existing answer to the same race.

**Result.** No event for the write-back (a store repair, not a decision); a failed write-back gives one store-failure deny naming it.

**Consequence.** A store edit no handle adopted, made inside that window, is still lost; the window is two store calls long.
