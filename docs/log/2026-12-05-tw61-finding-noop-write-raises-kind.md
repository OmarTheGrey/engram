---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW61
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/test/unit/plane/noop-write-kind.test.ts
  - "ENGRAM_DELEGATION_SEED=987654 ENGRAM_DELEGATION_PATH=87:4:0:1:8:8:10:14:15:15:17:20:21:24:3:1:18:21:17:17:17:17:11:11:11:11 (card TW5's property, branch tw5-delegation-invariant)"
supersedes: none
---

**What.** The review of card TW5 found that a person's write of unchanged content records her agent's text as hers. `ENGRAM_DELEGATION_SEED=987654` fails TW5's property on SQLite after 88 runs, path `87:4:0:1:8:8:10:14:15:15:17:20:21:24:3:1:18:21:17:17:17:17:11:11:11:11`; seed 31337 fails the same at run 854. Credit: the review of card TW5.

**Why.** Shrunk: the agent's import (claims user, retired: `model`); its rewrite as a candidate; the person's close (kept `model`, card E2.15); her second write, same content and `valid_to`, which is no close, so `withPlaneProvenance` records `user`; then the authority actor's acceptance under delegated authority.

**Result.** The item is active, kind `user`, holding the agent's text. No colleague read it (`engram/grant/held-untrusted` still refuses a grant). Replayed in process by `noop-write-kind.test.ts`, which fails on main; an identical re-save moving the text into a role was also allowed there.

**Consequence.** Card TW61.
