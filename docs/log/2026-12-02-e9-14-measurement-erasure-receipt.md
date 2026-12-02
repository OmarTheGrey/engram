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
supersedes: docs/log/2026-12-01-e9-14-measurement-erasure-receipt.md
---

**What.** The erasure receipt's proof of concept rerun after the review fix pass, on SQLite fixture files over a fake store, no model, never a hypothesis result (MANIFEST row, commit 9ac86cc6, sha256 8fb9bb3c...658e, the same on two runs).

**Why.** The fix pass binds the store, checks the log's bytes under redaction and adds the review's cases.

**Result.** 30 cases, 30 as expected; 15 of 15 tamperings invalid (another store and an item put back among them); 12 of 12 unprovable cases unchecked, none valid; 3 valid, each on a reclaimed file. The envelope is 4,995 bytes, sha256 56b51ff1...8378. It moved from 6b64a481...cd09.

**Consequence.** Register, page and ledger regenerated; rewrite the commit to the squash commit after merge.
