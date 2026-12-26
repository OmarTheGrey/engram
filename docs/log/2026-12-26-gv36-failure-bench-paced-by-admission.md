---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/bench/ttft.ts
  - packages/gateway/src/app.ts
  - research/configs/gateway-ttft.json
supersedes: none
---

**What.** With card GV22's admission control on by default, the time-to-first-token harness could give no result: one asker sends every pair, and 257 of 300 guarded questions in `annotate`, 255 in `strict`, were refused.

**Why.** Its author wrote it before admission control was under the gateway, and its tests ask too few pairs to pass the burst of 20. The harness counted each refusal as an error, so nothing wrong would have been written.

**Result.** The harness starts the gateway with `--guard-admission off`, as card GV23's surfaces harness starts its server; the same run on a loaded machine has no error, and its table is marked not a result. The review also made admission a required choice of the gateway's options, a value or `false`: two callers had left it out.

**Consequence.** The measurement still waits for a quiet machine.
