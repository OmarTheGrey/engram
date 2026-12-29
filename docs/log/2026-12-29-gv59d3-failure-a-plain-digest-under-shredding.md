---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/store-marks.ts
  - packages/adapters/src/sealing.ts
  - packages/core/test/unit/plane/store-marks.test.ts
supersedes: none
---

**What.** Under shredding, the marks of a small store held the plain SHA-256 of each file's bytes.

**Why.** Only a stamp the store called certain was put under the log's digest key. The sealing wrapper does not pass that word on, since what opens turns on a key, so its stamps, which are digests of the same bytes, were kept as they came.

**Result.** Every stamp is now kept as a keyed digest, whatever its store says of it. A test reads the table for each stamp as the store gave it.

**Consequence.** What is kept must not depend on a flag that says something else. The files hold sealed text, so no plain words could be tried against the digests.
