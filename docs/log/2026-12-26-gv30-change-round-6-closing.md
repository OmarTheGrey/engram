---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV30
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - test/e2e/mcp.e2e.test.ts
  - packages/server/test/noninterference.test.ts
  - docs/roadmap.md
  - docs/design/govern-console.md
  - packages/cli/test/tui/parity-surfaces.test.ts
supersedes: none
---

**What.** After the whole suites ran on round 6's merged head, four tests had their time limits raised, two accept both answers card GV65's hook gives, and the console's register gained the gateway's command and tool.

**Why.** Two noninterference checks on Postgres ended at 31 and 36 s against a limit of 30, and a hook test starts a hook for each of its inputs, about 10 s each on this machine. A hook that cannot see its record made in 5 s denies first and says so.

**Result.** No assertion was dropped: the call is denied in both answers, and the walk found the late record in the log. No product code changed.

**Consequence.** Ten seconds for a hook is card GV59's to bring down.
