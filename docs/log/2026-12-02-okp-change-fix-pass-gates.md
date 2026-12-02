---
date: 2026-12-02
author: claude-agent
type: change
card: OKP
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - packages/core/test/unit/crypto/rotate.test.ts
  - packages/server/test/operator-key.test.ts
  - packages/cli/test/operator-key.test.ts
supersedes: none
---

**What.** Ran the fix pass's gates with `ENGRAM_OFFLINE=1`, each project alone.

**Why.** The coordinator's fix pass of 2026-12-02 asks for them.

**Result.** `@engram/core` 4,167 passed, 1 skipped, and `test/replay/rebuild.test.ts > postgres` timed out under load, then passed alone (2 tests); `@engram/server` 205 passed, 2 skipped; `@engram/cli` 1,212 passed, 1 skipped; `@engram/pi-extension` 267 passed, 1 todo; `make test-invariants` 23 passed; `make lint` and `make lint-docs` exit 0.

**Consequence.** Main is merged later, after card ERASE-RES, with the residue row rerun then.
