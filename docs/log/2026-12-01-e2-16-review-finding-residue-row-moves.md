---
date: 2026-12-01
author: claude-agent
type: finding
card: E2.16
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/results/h3-erasure-residue.json
  - packages/core/src/residue.ts
  - packages/core/src/db/migrate.ts
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out <tmp>"
supersedes: none
---

**What.** Migration 8 (the digest key table) moves the unregistered row `h3-erasure-residue.json`, which the card does not name. The rerun gave sha256 aa620ac7... against the committed 45b037c2....

**Why.** `scanLog` (`packages/core/src/residue.ts`) counts every row of every table besides items, explanations and events as `log-other`. `schema_migrations` gains one row, and each run scans 20 times. Research runs make no key, so `digest_keys` stays empty.

**Result.** Only `searched.log-other` changes, 140 to 160 in all eight backend and store runs, and `outcomes_sha256` with it. No residue hit, needle or retention changes. The row was not regenerated, as the guard asks.

**Consequence.** For the orchestrator: name the row's move in this PR (regeneration takes 25 minutes), or keep the table out of the migrations. Any later migration moves it the same way.
