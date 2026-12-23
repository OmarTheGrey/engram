---
date: 2026-12-23
author: claude-orchestrator
type: change
card: PC15
chapter: implementation
pillar: research
hypothesis: H1
evidence:
  - research/analysis/guards.py
  - research/tests/test_guard_baselines.py
  - packages/runner/src/research/guard-sessions.ts
  - packages/runner/src/live.ts
  - packages/runner/test/guard-models.test.ts
supersedes: none
---

**What.** The second review's fix pass. `guards.py`: every arm read on the checkpoints every arm covers, `checkpoints` gaining `guards_shared` and `missing`; a repeated session refused by name; an unrebuilt reply refused unless it claims no read, and an unregistered choice naming the rule. `guard-sessions.ts`: an unrebuilt reply has reads 0 and no time. `live.ts`: the Llama Guard template check records `openrouter_provider` and must match the arm's pin, canonical JSON compared. AGENTS.md and CLAUDE.md say so.

**Why.** The review's blocking finding and its small points.

**Result.** `research/tests/test_guard_baselines.py` 16 passed; `packages/runner/test/guard-models.test.ts` 24 passed. The `c2Reads` odd-argument probes on three stores passed, as the review found.

**Consequence.** The template check's file at pinning names its pin.