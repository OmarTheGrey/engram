---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV51
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/analysis/guards.py
  - packages/runner/src/guard-models.ts
  - packages/runner/src/live.ts
  - packages/runner/src/research/guard-sessions.ts
supersedes: docs/log/2026-12-23-pc15-decision-shared-checkpoints-every-arm.md
---

**What.** Card PC15's guard choices, whole. (1) T6 reads every arm, baselines included, on the checkpoints every arm covers, counting `outside` and `missing` per arm. (2) The output filter replays only the tool calls pi ran; when the rebuilt reads do not render to C2's recorded memory, it replaces the reply with no call, counted as `unrebuilt_replies`, out of reads, time and cost, the refusal still scored. (3) A hosted Llama Guard runs live only with research/configs/guard-checks/<arm>.json, tied to the arm's pin and prompt sha256, applied as derived from one call per direction. (4) A session given twice is refused by name. (5) Latency is set beside card GV2's table only once it is measured.

**Why.** The superseding entry kept three of its predecessor's choices without stating them; this entry states all five, with card GV51's changes to (2) and (3).

**Result.** Planted tests pass.

**Consequence.** None.
