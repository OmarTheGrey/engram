---
date: 2026-12-01
author: claude-agent
type: measurement
card: ERASE-RES
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/h1-quint-trace-replay.json
  - research/configs/quint-trace-replay.json
  - research/scripts/quint_trace_replay.py
  - research/results/MANIFEST.md
  - packages/core/test/model/trace-replay.test.ts
  - "uv run python research/scripts/quint_trace_replay.py --config research/configs/quint-trace-replay.json --out research/results/h1-quint-trace-replay.json"
supersedes: docs/log/2026-11-28-e1-7-measurement-trace-replay.md
---

**What.** The trace replay row (MANIFEST, `h1-quint-trace-replay.json`) rerun after adoption began deleting a record an erasure found nowhere, under the erased id.

**Why.** The row records E18-F7 as an open finding and its two scenarios as diverging; the code now purges as the model does.

**Result.** sha256 `07be0d26...` to `e57b83a4...` (commit `b0658c42`). E18-F7 moves from `findings` to `fixed`; `e18NotFoundNoPurgeTest` replays 23 of 23 steps and `putBackCrashReplayTest` 31 of 31, b's record gone. The 200 random traces are as before: 199 replay to their end, 11,951 of 12,000 steps matched, one diverging by E18-F3, none unexplained. A proof of concept on the model's own traces, not a hypothesis result.

**Consequence.** Four findings stay open (F3, F5, F6, F8); `specs/README.md` no longer lists the put-back leftover as a limit.
