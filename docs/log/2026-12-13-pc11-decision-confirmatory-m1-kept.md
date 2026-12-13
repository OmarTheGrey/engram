---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - packages/runner/test/pc10-spend.test.ts
  - research/configs/h1-gatemem.json
supersedes: none
---

**What.** The Models table's M1 stays DeepSeek V4 Flash for the confirmatory design; only the pilot configs move to Qwen4-35B-A3B.

**Why.** The card names the pilot configs alone, and the confirmatory configs, ceilings and ratios are kept as their record. The orchestrating session's reading.

**Result.** `h1-gatemem.json` and the other registered configs still pin Flash at `deepinfra/fp8`; the pilot configs name `prereg/M1` with the roster's Qwen4 routing, which the runner accepts since the command line names the model. `pc10-spend.test.ts` now checks the registered configs only.

**Consequence.** Where the pre-registration says M1 of a run, it is the roster's.
