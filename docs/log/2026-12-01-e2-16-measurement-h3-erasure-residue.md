---
date: 2026-12-01
author: claude-agent
type: measurement
card: E2.16
chapter: results
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/configs/h3-erasure-residue.json
  - research/results/MANIFEST.md
  - packages/core/src/residue.ts
  - packages/core/src/db/migrate.ts
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
supersedes: docs/log/2026-11-28-x19-measurement-erasure-residue-review.md
---

**What.** The unregistered engineering-check row `research/results/h3-erasure-residue.json` moved, as the orchestrator named under the lead's delegation: sha256 aa620ac7..., commit 58e87a10.

**Why.** Card E2.16's migration 8 (the per-log digest key table) adds one `schema_migrations` row. `scanLog` counts every row of every table besides items, explanations and events as `log-other`, and each run scans 20 times. Research runs make no key, so `digest_keys` stays empty.

**Result.** Only `searched.log-other` moved, 140 to 160 in all eight backend and store runs, with `outcomes_sha256` over it. No residue hit, needle, tier count or retention changed, and no register headline value changed. Two reruns gave the same sha256.

**Consequence.** Any later migration moves this count the same way.
