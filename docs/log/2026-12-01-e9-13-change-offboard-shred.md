---
date: 2026-12-01
author: claude-agent
type: change
card: E9.13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - packages/core/test/unit/crypto/seal.test.ts
supersedes: none
---

**What.** Key destruction as a recorded step of offboarding: under shred the report's transaction shreds the person scope's data key, the reason names the versions, the report carries `shredded` and says what the shred reaches; SQLite's WAL is truncated after it.

**Why.** Step 3 of the card; ADR 0051's decisions 5 and 9.

**Result.** Tests: the key's tombstone, the report's reason, a copy of a sealed body taken before opening only to the marker, the chain verifying across the shred, a store failure keeping the key until the rerun.

**Consequence.** Card E9.14's receipt can name the versions shredded from the report.
