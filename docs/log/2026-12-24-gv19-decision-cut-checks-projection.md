---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/rollup.ts
  - packages/core/src/log/projection-verify.ts
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
supersedes: none
---

**What.** A cut runs `compareProjection` (what `engram log verify --projection` runs) in its own transaction under the log's lock, and saves a snapshot only on OK. Otherwise its boundary names no projection, `snapshot_skipped` says which row differs, and the CLI prints it.

**Why.** The review offered this or building the payload by replaying from the previous snapshot into a scratch copy. Both cost work of the order of the log, like the cut's chain walk; the comparison reuses a reviewed check, needs no scratch copy of a Postgres projection in SQLite, and refuses an edited digest wherever the handle opens the key. A digest the handle cannot open stays unchecked, as in verify.

**Result.** The lead's instruction of 2026-12-03: "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me".

**Consequence.** Only an operator's cut pays it; no guard path changes.
