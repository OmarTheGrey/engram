---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV21
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/bench/src/rls/run.ts
  - packages/bench/scripts/rls-baseline.ts
  - research/results/gv-rls-baseline.json
supersedes: none
---

**What.** One rerun of gv-rls-baseline lost its Postgres connection (ECONNRESET) after all 3,344 probes, at the count of `explanations`. The rerun before it and the one after it ended with exit 0 and the committed bytes.

**Why.** Likely, not shown: that count made Postgres start a parallel worker, and Windows could not start it (0xC0000142). The server then ends every session. On a throwaway server, a worker made to die with that code gave the same error.

**Result.** Not shown: that the bench's own count plans a parallel worker. An EXPLAIN of that count, asked of the bench's server before it stops, would settle it. A plan with no parallel worker would refute it. The server's log of the failed run was not kept.

**Consequence.** No run was made for this alone. The next rerun of the row can print the plan.
