---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/strict.ts
  - packages/gateway/test/gateway.test.ts
supersedes: none
---

**What.** The first drafts that did not hold: a numbered list's `1.` was a sentence of its own to core, so every item of a cited list was refused; and the tests ran scrypt for each gateway they made.

**Why.** The filter kept the number with its sentence, but core split it off again.

**Result.** The number is now set aside, the sentence checked, and both shown together, never the number alone. The tests share one set of credentials: the file went from 56 to 16 seconds.

**Consequence.** Nothing further.
