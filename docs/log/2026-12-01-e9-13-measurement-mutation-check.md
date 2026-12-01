---
date: 2026-12-01
author: claude-agent
type: measurement
card: E9.13
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/crypto/seal.test.ts
  - packages/core/src/crypto/sealed.ts
  - packages/core/src/plane/offboard.ts
supersedes: none
---

**What.** Two hand mutations of the key paths, each reverted after the run.

**Why.** The testing convention asks a key test per deliverable to be shown to bite.

**Result.** `storedEvent` returning the event unsealed: 4 of 22 seal tests fail (sealed bodies, the shred, promotion, lint evidence). `shredDataKeys` skipped in offboarding: 4 fail (the shred, the refused write, the kept key, the tombstone).

**Consequence.** Nothing.
