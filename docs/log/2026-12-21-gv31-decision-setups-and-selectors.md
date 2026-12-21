---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/noninterference-kit.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** Nine setups (in memory, keyed with a signed checkpoint, shred, files with an ingest cache, credentials, waiver, delegated in process, a delegate key, a minted key), one witness each. Request-only documents (policyTest's policy and suite, policyDiff's candidate and ceiling, simulate's policy and workload) are named whole, their handlers checked to read only the workspace's policy or Plane.simulate's scratch logs. Without the option, under delegation, each log is sent the plan its own plane words, the plan's difference recorded at `request.plan`.

**Why.** Sending L1's plan to both without the option makes every later answer differ, burying the cause; sending each its own judges the act apart from its words, and under the option L1's plan goes to both and must hold.

**Result.** Every setup ran in report mode; no entry is newly marked unreached.

**Consequence.** Card GV9's level and category pairs join as one hidden operation.
