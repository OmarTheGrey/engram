---
date: 2026-12-01
author: claude-agent
type: measurement
card: E9.13
chapter: results
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
  - research/configs/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json
supersedes: docs/log/2026-12-01-e9-13-measurement-erasure-residue-shred-regenerated.md
---

**What.** The shred row regenerated after the verification's V-4 fix and the merge of main (#191 to #201), a proof of concept on synthetic canaries and scripted summaries: sha256 `bc4c9f32...82e0c`, commit f282267e; three runs one after another, byte-identical.

**Why.** The verification found the row did not regenerate to its committed bytes: Postgres with Letta counted 18, then 19, wrapped keys in its WAL.

**Result.** Canary text in the log's bytes 0 of 160 on both backends; SQLite with files 2 of 200 anywhere, both provenance hashes; SQLite keeps no wrapped key; Postgres keeps 20 of 20 in its heap and its WAL in every store, now that a split key is still found; its heap holds 153 to 160 provenance hashes.

**Consequence.** Register, page and claims ledger regenerated.
