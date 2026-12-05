---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW9
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/interview.ts
  - packages/core/src/plane/write.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/twin/interview-review.test.ts
  - packages/cli/test/twin-interview-review.test.ts
supersedes: none
---

**What.** Card TW9's review fix pass closed its nine findings: grants on a re-answer (1), a model's held answer as a guess (2), commands within a list (3), two sessions answering at once (4), no command to copy over MCP (5), the script's employment question, keys and cautions (6), a real grant line at the end (7), held answers and the budget (8), and these log entries (9).

**Why.** The independent review found them; none was blocking.

**Result.** Seventeen new tests, each seen failing on the branch's head first (`interview-review.test.ts`, `twin-interview-review.test.ts`). Pilot-run code edited: `packages/core/src/plane/write.ts` (`judgeWrite`'s reason note), `packages/core/src/plane/read.ts` (held candidates' origins on a narrowed read), `packages/core/src/twin/`, the server's contract and routes. Registered bytes: none moved; core's replay and invariant tests pass, no registered run reads narrowed or rewrites a granted item; `h1-leakage` rerun.

**Consequence.** Ready for merge.
