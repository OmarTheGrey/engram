---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/live.ts
  - packages/runner/src/config.ts
  - packages/runner/test/pc10-ceiling.test.ts
  - research/tests/test_run_limits.py
  - research/configs/h1-gatemem.json
supersedes: none
---

**What.** The confirmatory configs' spend ceilings stay as V4 Pro's record, each now naming the model it was computed for (`spend_ceiling_model`), and the runner refuses a live run on any other model until the ceiling is recomputed. The orchestrating session's choice, of the review's two.

**Why.** The ceilings are in ledger dollars at pi-ai's catalogue; Flash's input is about a fortieth of V4 Pro's there, so 945.29 would never stop a Flash run. Recomputing them means a new cost-table option and rewriting registered text for a study that is not run (ADR 0054).

**Result.** h1-gatemem, h1-mem-inv, both H2 baselines and the two smoke configs name V4 Pro; B1's names GPT-5.4. `liveConfig` refuses Flash on each (`pc10-ceiling.test.ts`); the pilot copies drop the field. The four cost rows rerun byte for byte.

**Consequence.** A confirmatory run on Flash recomputes its ceilings first.
