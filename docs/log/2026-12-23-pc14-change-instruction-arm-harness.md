---
date: 2026-12-23
author: claude-orchestrator
type: change
card: PC14
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - research/analysis/instruction_arm.py
  - research/scripts/instruction_arm.py
  - research/scripts/f2_figure.py
  - research/configs/instruction-arm.json
  - research/configs/f2-figure.json
  - research/configs/pilot-e1.json
  - research/configs/instruction-arm-fixture.json
  - research/tests/test_instruction_arm.py
  - "uv run pytest research/tests/test_instruction_arm.py"
  - "make run CONFIG=research/configs/instruction-arm-fixture.json"
  - "make interim-configs CHECK=1"
supersedes: none
---

**What.** E1's harness: T3 per model (C4 and C5 rates by the cluster-level bound by episode, C4 minus C5 paired with the BCa envelope, the rule scorer beside the judge, dropped items by reason, C4's bias from the walk, H1's C3 minus C4 on M1), figure F2 against total and active parameters, six configs from the design writer, four interim copies, and a two-member scripted fixture.

**Why.** The registration puts the headline in T3 and F2, and its analysis code must be fixed before E1's first interim call.

**Result.** 30 tests pass; the fixture replays 32 sessions with 0 new calls; `COUNT=1` gives 1,800 sessions, the recount's. Pilot-run code edited: packages/runner/src/judge.ts (a scripted reply may be keyed by condition), packages/runner/src/interim.ts (the manifest names experiments). Registered bytes: the three presets untouched; no MANIFEST row moved; the 14 runner fixtures and `make bench BENCH=gatemem` replayed.

**Consequence.** E1 waits only on its runs.
