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

**What.** Card TW9's review fix pass closed its nine findings (grants on a re-answer, held guesses, list commands, concurrent answers, no command over MCP, the script, the grant line, held answers and the budget, logging).

**Why.** The independent review found them; none was blocking.

**Result.** Eighteen tests, seventeen seen failing first. Pilot-run code edited: `plane/write.ts` (`judgeWrite`'s note, only on the owner's rewrite dropping a live grant), `plane/read.ts` (held candidates' origins, only on a narrowed read asking for both), `twin/`, the server's contract and routes. Registered bytes: none moved. Rerun by their scripts, matching MANIFEST: h1-gatemem-reach, h1-c4-verdict-agreement, h1-redteam, h1-crosswalk, h1-policy-cases, h1-consent-gate, h1-secret-guard, h3-erasure-receipt, h1-audit-report, h1-drift-fixture, h1-gate-mutation-audit; `make bench BENCH=gatemem` and the b6, l3, d2 and d3 fixtures, 0 new calls; the C7 snapshot passes; no fixture or workload rewrites a granted item.

**Consequence.** Ready for merge.
