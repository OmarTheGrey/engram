---
date: 2026-12-01
author: claude-agent
type: change
card: OKP
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - packages/core/test/unit/crypto/rotate.test.ts
  - research/results/h3-erasure-residue-shred.json
supersedes: none
---

**What.** Ran the card's gates with `ENGRAM_OFFLINE=1`, each project alone, and reran the one research row the change reaches.

**Why.** The change touches `ensureDataKey`, which the residue check under shred calls.

**Result.** `@engram/core` 4,166 passed and 1 skipped (140 files); `@engram/server` 201 and 1 skipped; `@engram/cli` 1,209 and 1 skipped; `@engram/pi-extension` 267; `@engram/mcp` 180; `@engram/pi-package` 15; `@engram/adapters` 746 and 50 skipped; `make test-invariants` 23; `make lint` and `make lint-docs` clean. `research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json` rerun alone: sha256 bc4c9f32dc35c2a48d1fd1537e2d7cac9f2c98fac522c80f634a3ae9b9c82e0c, equal to the committed file's, in 17 min 34 s.

**Consequence.** No MANIFEST row moves.
