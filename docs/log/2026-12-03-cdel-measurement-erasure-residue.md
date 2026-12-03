---
date: 2026-12-03
author: claude-agent
type: measurement
card: CDEL
chapter: results
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/configs/h3-erasure-residue.json
  - research/results/MANIFEST.md
  - uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json
supersedes: docs/log/2026-12-02-erase-res-measurement-erasure-residue.md
---

**What.** The row `h3-erasure-residue.json` (MANIFEST) rerun alone after adoption's purge moved to the store's conditional delete.

**Why.** The purge, every store's delete path and the residue check's fault wrappers changed, so the row is reachable; its config gained one limit naming the purge's conditional delete and Mem0's best-effort window.

**Result.** sha256 `c0960cdf...` to `083d0d8c...` (commit `c5cecdfd`, 29 minutes). A structural diff of the result against the committed one finds one difference: `limits` gains that sentence. Every count, in every run, tier and store, is unchanged: no run edits a record during a purge, so the conditional delete deletes what the unconditional one did. An engineering check on scripted cassettes, not a hypothesis result.

**Consequence.** The register and the claims ledger read the new sha256.
