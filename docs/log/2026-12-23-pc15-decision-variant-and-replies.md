---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: PC15
chapter: design
pillar: research
hypothesis: H1
evidence:
  - packages/runner/src/run.ts
  - packages/runner/src/gatemem-probe.ts
  - research/configs/e3-guard-output-filter.json
supersedes: none
---

**What.** A guard arm is a field of the GateMem runner config, not a new config kind, so the journal, resume, shards, spend cap, price check and interim class apply unchanged. Its sessions are labelled `C2+<arm>` with cache preset `guard-<arm>`, never a registered preset nor `none`. A guard config may name no condition, since its baselines are H1's rows. The output filter replays this run's C2 session offline, or reads H1's C2 row from `.engram/runs/pilot-h1-live/pilot-h1-gatemem/results.jsonl`, and rebuilds the reads' items by replaying the row's tool calls. The durable runner refuses a guard config. `gatemem-probe.ts`, outside the card's Paths, carries the guard, which needs the checkpoint's mapping.

**Why.** No registered row or key may move; no answering call may be made for the filter.

**Result.** The 14 registered fixtures replay with zero new calls.

**Consequence.** Card PC5 confirms H1's run folder.