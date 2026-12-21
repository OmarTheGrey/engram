---
date: 2026-12-21
author: claude-orchestrator
type: change
card: TW18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_h3_erasure_residue.py
  - "uv run pytest research/tests/test_h3_erasure_residue.py -q"
supersedes: none
---

**What.** `research/tests/test_h3_erasure_residue.py` pins the migration count the two erasure-residue rows were generated at (`ROWS_GENERATED_AT_MIGRATIONS = 13`) and reads core's count from the `MIGRATIONS` array in `packages/core/src/db/migrate.ts`.

**Why.** Every new migration moves both rows' `searched.log-other` by 20, and three cards missed it, since only `make test-repro` hashed the rows.

**Result.** Before: nothing in `make test` noticed. After: a new migration fails `make test` with the commands that rerun the rows. A second test ties the pin to the committed bytes: under redaction every run's log-other is 20 times the pin, and under shred it is the redaction value plus 20 times the shredded keys, so neither row nor the pin can move alone. Against the stale rows it failed (240 against 260), as it should. No row's bytes depend on it.

**Consequence.** A card adding migration 14 reruns both rows and raises the pin in the same branch.
