---
date: 2026-12-01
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
supersedes: docs/log/2026-12-01-e9-13-measurement-erasure-residue-shred-deterministic.md
---

**What.** The shred residue row (MANIFEST, `h3-erasure-residue-shred.json`) rerun with Mem0 and Letta behind their sealing wrappers and each person scope adopted once after the offboardings.

**Why.** The card's goal: shredding the key leaves Mem0's own files and Letta's git history unreadable, and the purge at adoption empties the live tiers but for a store that refuses the delete.

**Result.** sha256 `bc4c9f32...` to `7a9ecfcc...` (commit `722a6d32`), 20 minutes. Canary text found in Mem0's files: 0 of 160 countable on both backends (139 before); in Letta's git objects: 0 (160 before). What remains there is each fact's provenance hash, unsealed by design (Mem0 120, Letta 159). The live tiers hold one record per run, the one whose store refuses the delete (two before). MCP memory file, unsealed: its one left record's text. A proof of concept on synthetic canaries and scripted summaries, not a hypothesis result.

**Consequence.** Register, results page and claims ledger regenerated.
