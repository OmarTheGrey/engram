---
date: 2026-12-01
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/crypto/keys.ts
  - packages/core/src/crypto/digest-key.ts
supersedes: none
---

**What.** A new data key or digest key may be wrapped only under the operator key the log's live keys are under.

**Why.** Without it, a surface still running with the old key after a rotation would add a key the old key opens, breaking the rotation's promise.

**Result.** One SELECT per new key, inside the inserting transaction.

**Consequence.** Running surfaces must be restarted after a rotation.
