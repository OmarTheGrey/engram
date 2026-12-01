---
date: 2026-12-01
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
supersedes: none
---

**What.** The erasure receipt's proof of concept on chained SQLite fixture logs over a fake store, no model, never a hypothesis result (MANIFEST row, commit e49be54b, sha256 6b64a481...cd09, the same on two runs).

**Why.** The lead asks for every working mechanism to be a reproducible result.

**Result.** 19 cases, 19 with the expected verdict, failed check and unchecked checks; 12 of 12 tamperings of the receipt, the log or the store invalid; 4 of 4 unprovable cases (no trusted key, no store, a store's own history, the log's pages unread under shred) unchecked, none valid; 3 valid. Three items erased in the fixture; the envelope is 4,203 bytes, sha256 787aa3bf...2a7c.

**Consequence.** Claim `erasure-receipt` in the ledger at measured model-free; rewrite the MANIFEST commit to the squash commit after merge.
