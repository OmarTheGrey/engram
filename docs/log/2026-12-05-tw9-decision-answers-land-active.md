---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW9
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/interview.ts
  - packages/cli/test/twin-interview.test.ts
  - packages/core/test/unit/twin/interview.test.ts
supersedes: none
---

**What.** A typed interview answer lands active, standing confirmed; `--candidate` holds it instead. The card said candidate; decided by the orchestrating session under the lead's words of 2026-12-05.

**Why.** The twin profile's person scope needs no review, and the person is typing their own words: a candidate would ask them to accept what they just wrote, and the profile would show nothing grown. Nothing is shared either way until the person grants it.

**Result.** `answerInterview` writes status active at the actor's source: the person's answer is `user` and confirmed; an agent's is `model`, the twin's guess. A gate that requires review still holds it. The acceptance test asserts active by default and candidate with the flag.

**Consequence.** Card TW8's confirm turns an agent's answers into the person's.
