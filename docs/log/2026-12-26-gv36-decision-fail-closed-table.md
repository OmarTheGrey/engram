---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV36
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/guard.ts
  - packages/gateway/test/gateway.test.ts
supersedes: none
---

**What.** What a caller gets when the guard gives no context: an undecided guard (its deadline passed at the lock) forwards the chat without memory in `annotate`, and answers the refusal in `strict`; a guard refused or failed stops the request.

**Why.** The plan's rule 4 forbids an ungoverned read, not a chat without memory; but a log that cannot record is a fault an operator must see.

**Result.** `x-engram-guard: undecided`; 503 or 429 with Retry-After for admission control; 503 for a failure; the upstream is called in the first case only.

**Consequence.** A busy log degrades chat to what the team had before, and never releases memory it did not record.
