---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/principal.ts
  - packages/core/test/property/principal-snapshot.test.ts
supersedes: none
---

**What.** The first build appended the generation to every reach identity (`@0`). The principal snapshot property failed on both backends: a snapshot built on an empty log (no epoch row, identity null) missed after the log's first event wrote the row (identity `@0`).

**Why.** A generation of 0 changed the identity though nothing had been rebuilt.

**Result.** The generation joins the identity only above 0; all 31 tests of the file pass.

**Consequence.** A log never rebuilt keys its snapshots exactly as card GV50 left them.
