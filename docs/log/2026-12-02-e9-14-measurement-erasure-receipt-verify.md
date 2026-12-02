---
date: 2026-12-02
author: claude-agent
type: measurement
card: E9.14
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-receipt.json
  - research/results/MANIFEST.md
  - research/configs/erasure-receipt.json
  - uv run python research/scripts/erasure_receipt.py --config research/configs/erasure-receipt.json --out research/results/h3-erasure-receipt.json
supersedes: docs/log/2026-12-02-e9-14-measurement-erasure-receipt.md
---

**What.** The erasure receipt's proof of concept rerun after the verification fixes, from research/configs/erasure-receipt.json, on SQLite fixture files over a fake store, no model, never a hypothesis result (MANIFEST row, commit dda03f26, sha256 1c595a12...61e4, the same on two runs).

**Why.** Another store identity is now unchecked, and the receipt states the bytes check's overflow-page gap.

**Result.** 30 cases, 30 as expected; 14 of 14 tamperings invalid; 13 of 13 unprovable cases unchecked, another store among them; 3 valid. The envelope is 5,455 bytes, sha256 54e30e4e...0d23. It moved from 8fb9bb3c...658e.

**Consequence.** Register, page and ledger regenerated.
