---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW14
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/disclosures.ts
  - research/results/h1-leakage.json
supersedes: none
---

**What.** The review probed the record at scale: a log of 10,006 events holding 10,000 entries answered in 140 ms with 8 prepared statements.

**Why.** The projection replays the whole log and loads every explanation row on each call, with no index of its own.

**Result.** One pass over the log, a fixed handful of statements whatever its size; no pagination is needed at fixture or dogfood size.

**Consequence.** A deployment with a much longer log could add an `after` cursor; not needed now.
