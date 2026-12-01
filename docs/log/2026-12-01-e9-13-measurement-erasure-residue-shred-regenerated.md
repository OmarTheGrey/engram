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
supersedes: docs/log/2026-12-01-e9-13-measurement-erasure-residue-shred.md
---

**What.** The shred row regenerated after the review fix pass and the merge of main, a proof of concept on synthetic canaries and scripted summaries: sha256 `347c01ad...b46c`, commit d956c011; two runs, one after the other, byte-identical.

**Why.** The review asked for the row to be shown reproducible; two earlier runs differed in Postgres's WAL (20 and 19 wrapped keys), since a time-based checkpoint could recycle a segment mid-run.

**Result.** With Postgres's checkpoints pinned for shred runs only: canary text in the log's bytes 0 of 160 on both backends; SQLite with files 2 of 200 anywhere, both provenance hashes; SQLite keeps no wrapped key; Postgres keeps 20 of 20 in the heap and 18 to 20 in the WAL; its heap holds 153 to 160 provenance hashes.

**Consequence.** Register, page and claims ledger regenerated.
