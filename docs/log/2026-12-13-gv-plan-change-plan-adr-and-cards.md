---
date: 2026-12-13
author: claude-orchestrator
type: change
card: GOVERN-PLAN
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/govern-plan.md
  - docs/decisions/0072-govern-the-real-time-memory-guardrail.md
  - docs/tasks/GV1.md
  - docs/tasks/GV30.md
  - docs/roadmap.md
supersedes: none
---

**What.** The Govern plan, ADR 0072 and thirty task cards, GV1 to GV30, were written; the roadmap gained "The Govern plan, 2026-12-13", the decision index its row, the consistency matrix twenty-three pairs, and the README a dated block.

**Why.** To turn the feedback meeting's requirements into cards the team can build one pull request at a time, as the Twin plan was.

**Result.** Seven phases: baseline, fast, sensitive, shown, scales, operable, voice, then evidence. Reading the code moved four details: the guard's timer and deadline clock are injected, since core reads no clock; a reach cache is keyed by the last reach-changing event, since every read appends an event; card GV9 rewrites no stored body and keeps the policy's version apart, so the chain verifies and no cassette key moves; one writer is enforced per served log only. Nothing is built.

**Consequence.** Card GV1 is first. No code changed.
