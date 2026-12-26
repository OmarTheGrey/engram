---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV57
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/global-setup.ts
  - packages/core/test/db/embedded-postgres.ts
supersedes: none
---

**What.** The shared test server keeps `fsync=on`.

**Why.** Its logs are thrown away, and nothing a killed process shows would be lost, so `fsync=off` looked free. No test but guard-harness, now on its own server, reads the setting or rests on crash recovery. It was to be taken only for a clear gain in time or disk writes.

**Result.** None was seen. Seconds for the eight files, without and with it: 245 and 210, 167 and 190, 192 and 223, and one run more with it, 183; 460 tests passed each time. In the third pair the disk took 4,473 MB without and 5,059 MB with it. Other work shared the machine, so a small gain could be hidden. The measurement was cut short to keep the machine calm for another card.

**Consequence.** A DROP on the shared server would still be slow; none is left in the core tests.
