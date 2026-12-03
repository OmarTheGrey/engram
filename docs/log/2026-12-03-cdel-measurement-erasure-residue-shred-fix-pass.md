---
date: 2026-12-03
author: claude-agent
type: measurement
card: CDEL
chapter: results
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
  - research/configs/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json
supersedes: docs/log/2026-12-03-cdel-measurement-erasure-residue-shred.md
---

**What.** The row `h3-erasure-residue-shred.json` (MANIFEST) rerun alone after the review fix pass of card CDEL.

**Why.** The fix pass changed the files, Letta and mcp-memory stores' conditional delete (a recreated file, the gone mark, recovery on every locked call, copy lines) and the config's CDEL limit, which now names the edits the digest does not see.

**Result.** sha256 `968610b3...` to `d069b5b2...` (commit `949d5f0d`, 20 minutes). Against the card's first run, one value differs: that limit sentence. Against main before the card, `limits` gains one entry and nothing else differs; every count in every run, tier and store is unchanged. An engineering check on scripted cassettes, not a hypothesis result.

**Consequence.** The register reads the new sha256.
