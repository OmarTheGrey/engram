---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ai-sdk/src/index.ts
  - packages/kit/src/index.ts
  - packages/ai-sdk/test/middleware.test.ts
supersedes: none
---

**What.** The AI SDK middleware asks its guard and then defuses the prompt while it waits; before, the prompt came first. `kit.ready()` makes the credential check when the application starts, so the first model call waits for one request and not two.

**Why.** Neither needs the other, and the model waits for both.

**Result.** Held by the order of things, not a clock: the guard is sent first, the model is called after both, and a guard that fails ends the call though the prompt was ready.

**Consequence.** pi is unchanged. Its sweep must come before its guard, both run in the process, and nothing else waits there: 19.7 ms at the median on the middle world under load.
