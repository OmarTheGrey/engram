---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: PC15
chapter: design
pillar: research
hypothesis: H1
evidence:
  - packages/runner/src/guard-models.ts
  - packages/runner/src/live.ts
  - research/analysis/guards.py
supersedes: none
---

**What.** Four choices of the fix pass. The T6 table reads every arm on the intersection, by item and seed, of the guard arms' checkpoints, and records each arm's sessions outside it rather than refusing them, since H1's baselines covering more is the expected case. The output filter replays only the tool calls pi would have run, and when the rebuilt reads do not render to the memory C2's row records, it replaces the reply with no call and counts it (`rebuilt`, `unrebuilt`), rather than refusing the row and stopping a paid run. A hosted Llama Guard's live run needs `research/configs/guard-checks/<arm>.json`. Latency is set beside card GV2's table (T7) only once that measured table exists, which the lead deferred.

**Why.** Each keeps the registered comparison sound and fails closed.

**Result.** Tested on planted rows.

**Consequence.** Backlog: the template check at pinning.
