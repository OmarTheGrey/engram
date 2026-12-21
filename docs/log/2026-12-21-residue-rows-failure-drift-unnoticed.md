---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: TW18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - packages/core/src/db/migrate.ts
  - docs/log/2026-12-09-tw19-measurement-erasure-residue.md
  - "PYTHONUTF8=1 make test-repro"
supersedes: none
---

**What.** The rows `h3-erasure-residue.json` and `h3-erasure-residue-shred.json` stopped reproducing at card TW18's merge (#312, `991dfe726`) and stayed stale on post-dogfood until 2026-12-21.

**Why.** TW18's migration 13 adds one `schema_migrations` row, counted in `searched.log-other` once per person scan. TW18's change entry reran the bench and runner fixtures, not these rows. Only the slow `make test-repro` hashes them, so no merge from #312 to #332 caught it. The same miss happened at migrations 8 and 12.

**Result.** Found on 2026-12-14 and bisected: 95f76ee1c and 6e36a0043 give 240 with 12 migrations, 991dfe726 gives 260 with 13. Under redaction the four SQLite runs' byte tiers moved too, a page-layout effect of the new table: each run's whole summary at 6e36a0043 is the committed row's, and at 991dfe726 the rerun's at f0ee4bfb3.

**Consequence.** A test in `make test` now pins the migration count the rows were generated at (the change entry of the same day).
