---
date: 2026-12-02
author: claude-agent
type: measurement
card: ERASE-RES
chapter: results
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
  - research/configs/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json
supersedes: docs/log/2026-12-01-erase-res-measurement-erasure-residue-shred.md
---

**What.** The shred residue row (MANIFEST, `h3-erasure-residue-shred.json`) rerun with every tier searched after the offboardings (`at_offboarding`) and after each scope's adoption (review finding ERASE-RES-3).

**Why.** The review asked that the adoption's effect read apart from the offboarding's.

**Result.** sha256 `7a9ecfcc...` to `d5912b64...` (commit `48c974f6`), the same bytes on two runs, about 15 minutes each. Canary text in Mem0's files and Letta's git objects: 0 at the offboarding and 0 after the adoption, on both backends (139 and 160 before Mem0 and Letta were sealed). Live tiers: 2 at the offboarding, 1 after. SQLite's database file: 2 at the offboarding (hashes), 1 after. The MCP memory file, unsealed: 2, then 1. A proof of concept on synthetic canaries, not a hypothesis result.

**Consequence.** Register, results page and claims ledger regenerated.
