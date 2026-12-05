---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW48
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/runner/scripts/local-model-demo.ts
  - Makefile
  - "make local-model-demo"
supersedes: none
---

**What.** `make local-model-demo [RUNS=<n>]`: one governed session (rn1's item under C5) recorded live on the local model into a fresh temporary cassette folder outside the repository, deleted after, printing the question, the model's tool calls, the plane's decisions with rule and reason, and the reply; with `RUNS`, a count of governed reads and correct actions.

**Why.** The review asked for a one-command proof a person can run.

**Result.** It picks `ENGRAM_LOCAL_BACKEND`, else Vulkan when it loads, else the CPU; it refuses, exit 2, naming the file and `make local-model`, when the weights are absent; it writes nothing in the repository and keeps no spend ledger.

**Consequence.** The twenty-run count comes from it.
