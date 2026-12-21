---
date: 2026-12-14
author: claude-orchestrator
type: finding
card: GV23
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/keys.ts
  - packages/server/src/auth.ts
  - packages/core/bench/guard-surfaces.ts
supersedes: none
---

**What.** Card GV23's amendment says the first call after start "pays scrypt once for a new key". The code does not cache: `verifyKeyHash` runs scrypt (N 16384) on every request that carries an API key, through `authenticate` in the credential guard, before any route.

**Why.** Card E8.12 chose a fresh check each request; no card has added a verified-key cache since.

**Result.** Every keyed guard pays the hash, warm or cold, so the keyed HTTP surface's warm time includes it. `make guard-surfaces` times HTTP with a key and under the waiver apart (`http_key`, `http`), and the served time in `POST /guard/stats` starts before the credential check, so the cost shows. Card GV2's table runs under the waiver and does not see it.

**Consequence.** A cache keyed by the key's id and hash, with revocation, belongs to card GV22 or GV25, not here.
