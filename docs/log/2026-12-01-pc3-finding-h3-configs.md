---
date: 2026-12-01
author: claude-agent
type: finding
card: PC3
chapter: design
pillar: research
hypothesis: H3
evidence:
  - research/configs/pilot-h3.json
  - packages/runner/src/lint-fault-set.ts
  - packages/runner/scripts/run.ts
supersedes: none
---

**What.** `research/configs/pilot-h3.json` cannot carry `spend_cap_usd`, and the grounded arm has no config: the fault-set schema is strict and has neither a cap nor an `evidence` field.

**Why.** Found writing H3's config. The runner also refuses a live lint run under a cap, since it is not checked between calls.

**Result.** `pilot-h3.json` names the 39 drawn states at seed 1 as the ungrounded arm; the design prices the grounded arm at the same shape. `make run CONFIG=research/configs/pilot-h3.json COUNT=1` counts 2,476 calls, against 2,475.6 from the set's mean shape.

**Consequence.** Card PC8 adds the per-call cap check, the cap field and `evidence` to the fault-set config before its live run.
