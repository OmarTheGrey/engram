---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/admission.ts
  - packages/server/test/admission.test.ts
supersedes: none
---

**What.** One actor holds at most 8 of the queue's 64 places (`--guard-admission 64/8,...`). One more of its own is refused with `engram/guard/rate`. A refusal's count goes to the server's stderr each minute it moves.

**Why.** Four actors' bursts of 20, or one actor's guards that hang, filled the queue and every other actor was refused as an overload. The refusal is the actor's own doing, so it carries the rate's rule. No log or export holds a refusal, and under `--noninterference` nobody could see one.

**Result.** The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Consequence.** Filling the queue takes eight actors at once. The share binds before the burst of 20. An assistant serving many people through one credential has 8 guards at a time until card GV42. `POST /read` has no admission control.
