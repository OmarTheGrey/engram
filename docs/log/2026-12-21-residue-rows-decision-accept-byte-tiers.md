---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: TW18
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - docs/log/2026-12-21-residue-rows-measurement-erasure-residue.md
  - "node packages/bench/scripts/erasure-residue.ts --backend sqlite --store <store> --seed 20261128 --cassettes fixtures/cassettes/x19-erasure-residue --out <file> --work <folder>"
supersedes: none
---

**What.** The orchestrating session, under the lead's delegation of 2026-12-03 to close open items, accepted the redaction row's moved SQLite byte tiers and committed the regenerated row.

**Why.** Probes of each SQLite run at 6e36a0043 (before TW18) give the committed row's whole summary, and at 991dfe726 (TW18) today's rerun at f0ee4bfb3, a week apart, so the move is TW18's and deterministic. No live tier and no Postgres value moved, and cards TW40, TW11 and TW34 accepted moves of the same kind. The mechanism, SQLite's page layout after a new table, is the likely one, not proved.

**Result.** Every value that moved is named in the measurement entry of the same day.

**Consequence.** Nothing waits on it; a later migration may move the byte tiers again.
