---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: GV1
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/guard.ts
  - packages/server/src/contract.ts
  - packages/core/src/plane/read-reason.ts
supersedes: none
---

**What.** Four choices beyond the card. A purpose, an audience or a deadline is refused with `NotImplementedYet` naming card GV10, GV34 or GV7 (501 over the route, exit 2 at the CLI), before the log is touched. A question with no word is refused (400). The answer also carries `policy_id` (the read rule) and `policy`. The reason's clause goes last, `; guard` then `; cut to <k> of <n>`, and a parsed cut must be to what was returned, from more.

**Why.** A guard that ignores what it was asked is worse than a refusal, and 501 is the plane's word for an unbuilt part. An empty question returns everything reachable. A rule id and a policy label count nothing others appended (ADR 0073, decision 3).

**Result.** Each is tested in core, at the route and at the CLI.

**Consequence.** Cards GV7, GV10 and GV34 each lift one refusal.
