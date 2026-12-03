---
date: 2026-12-03
author: claude-agent
type: decision
card: RN2
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/decisions/0056-durable-runner-tasks-and-record-of-truth.md
  - packages/runner/scripts/run.ts
supersedes: none
---

**What.** The durable runner covers GateMem configs, the RN1 config's benchmark; MEM-INV-Bench, LongMemEval, lint and the Distill pipelines are refused under the flag, as is `MERGE=`.

**Why.** The card asks for the same runs as RN1, a GateMem config; the other run loops are separate functions, and silently running them on the default runner under the flag would mislead.

**Result.** `make run` exits 2 under `ENGRAM_RUNNER=durable` for those configs and for `MERGE=`, and for an `ENGRAM_RUNNER` other than `durable` or a width outside 1 to 16, before any folder is made (`durable.test.ts`).

**Consequence.** Backlog row "The durable runner for MEM-INV-Bench and LongMemEval".
