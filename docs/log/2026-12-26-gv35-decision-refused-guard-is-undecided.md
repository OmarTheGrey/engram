---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/kit/src/index.ts
  - packages/ai-sdk/src/index.ts
  - packages/kit/test/kit.test.ts
  - packages/ai-sdk/test/middleware.test.ts
supersedes: none
---

**What.** On card GV22's served guard, a recall that sent a deadline and was refused by admission control is an `UndecidedRecall`: no memory, no read, the refusal's rule in `policy_id` and `cut`. The middleware inserts nothing and the model is still called; the recall tool says the server refused it and why. A recall that sent no deadline throws, as card GV22 wrote it.

**Why.** The two cards met in the kit. Card GV22 threw for every guard with no decision; this card returned one for a deadline. A caller that sent a deadline takes an answer with no memory, and the plan's rule 4 makes a refused guard an empty context with a reason. Rejected: throwing, which stops every model call of a busy team.

**Result.** Tests with a real admission queue, in the kit and the middleware.

**Consequence.** An application that wants to retry reads `policy_id`.
