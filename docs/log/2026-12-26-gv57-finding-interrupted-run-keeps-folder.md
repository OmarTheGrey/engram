---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV57
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/embedded-postgres.ts
supersedes: none
---

**What.** An interrupted test run (Ctrl+C) leaves its embedded server's folder, `engram-pg-*`, in the temporary directory with the data in it.

**Why.** Asked when the card was accepted, and answered by reading embedded-postgres and async-exit-hook, not by a run. On a signal the library stops each server through its own `stop()`, which deletes the data only when `persistent` is false. Card GV21's form, taken here, sets it true and leaves the deletion to the helper's `stop()`, which a signal does not call. Before, the data went and the empty folder stayed.

**Result.** The helper's comment says so. Nothing else changed: the form lets the removal be tried again on Windows.

**Consequence.** Such a folder is safe to delete once no run is using it. `make clean-temp` does not look for this name.
