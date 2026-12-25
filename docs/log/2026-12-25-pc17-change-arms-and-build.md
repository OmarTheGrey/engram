---
date: 2026-12-25
author: claude-orchestrator
type: change
card: PC17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/ablation/arms.ts
  - packages/core/test/ablation/filter-after-rank.ts
  - packages/core/test/ablation/ablations.test.ts
  - packages/bench/test/ablation-unreachable.test.ts
  - packages/bench/scripts/ablations.ts
  - packages/bench/src/ablation/team-memory.ts
  - research/scripts/ablations.py
  - research/configs/ablations.json
  - packages/core/bench/guard.ts
supersedes: none
---

**What.** E9's ablations (T11): eight arms, two of them full systems and six with one mechanism off, among them the filter-after-rank build. `make ablations` asks the team-memory benchmark's test split of every arm and tabulates it; `MEASURE=1` times the arms with card GV2's harness, which now takes a variant in process; `SMOKE=1` is a tiny run.

**Why.** Card PC17; the evaluation plan's rule that each mechanism is shown to matter by turning it off.

**Result.** The build equals the guard with its filter moved, over random logs on both backends, and the guard itself when nothing is hidden. The switches are test code: no package's sources reach them. Pilot-run code edited: none. Registered bytes: no file under any package's `src` on the read or write path changed, so no fixture or bench was rerun.

**Consequence.** The latency half waits for a quiet machine.
