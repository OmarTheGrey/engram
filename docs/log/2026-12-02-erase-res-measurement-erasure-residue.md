---
date: 2026-12-02
author: claude-agent
type: measurement
card: ERASE-RES
chapter: results
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/configs/h3-erasure-residue.json
  - research/results/MANIFEST.md
  - uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json
supersedes: docs/log/2026-12-01-erase-res-measurement-erasure-residue.md
---

**What.** The redaction residue row (MANIFEST, `h3-erasure-residue.json`) rerun with every tier searched after the offboardings (`at_offboarding`) and after each scope's adoption (review finding ERASE-RES-3).

**Why.** One reading mixed the adoption's purge with the free pages its own events reuse.

**Result.** sha256 `58327464...` to `c0960cdf...` (commit `48c974f6`), the same bytes on two runs, 13 minutes each. Live tiers: 2 exposed canaries at the offboarding, 1 after the adoption, in all eight runs (the purge). SQLite's database file: 142, 143, 143 and 141 countable canaries at the offboarding (card X19's figures), 66, 81, 81 and 65 after the adoption (files, Letta, MCP, Mem0): page reuse, not erasure. Postgres moves by at most one. Mem0's files (139) and Letta's history (160) unchanged. An engineering check, not a hypothesis result.

**Consequence.** U7's offboarding residue is `at_offboarding`'s.
