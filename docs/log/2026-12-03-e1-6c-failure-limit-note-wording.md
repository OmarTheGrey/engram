---
date: 2026-12-03
author: claude-agent
type: failure
card: E1.6c
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/log/attacks.test.ts
  - packages/core/src/log/verify.ts
supersedes: none
---

**What.** The first rewording of the verifier's limit note broke card E1.6's test "no checkpoint at all is UNSIGNED, and the note says what that cannot detect (E1.6-7)" on both backends.

**Why.** That test matches "anyone with database access can cut the tail or rewrite"; the rewording had put "back to a checkpoint stored in the log" between "tail" and "or".

**Result.** `pnpm exec vitest run packages/core/test/unit/log/`: 2 failed of 122. The note was rephrased to keep the E1.6-7 sentence and add the stored-checkpoint case after it; 122 passed. The old test was not edited.

**Consequence.** None beyond the wording.
