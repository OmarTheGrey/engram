---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/view/src/govern.ts
  - packages/ui/src/rules.ts
  - packages/cli/test/tui/no-policy.test.ts
supersedes: none
---

**What.** The console counted writes held for review by looking for the plane's words in an event's reason, in code the terminal interface shares. The CLI's no-policy test refused it.

**Why.** A reason is drawn, never read for a meaning: a rewording in core would have changed the count in silence. The event itself names no status, since the reader is not given a candidate.

**Result.** The approval queue's answer names the event that opened each request, and the count uses that; without the queue's answer the page says so. Grouping by rule, which decides nothing but which the test cannot tell apart, moved to packages/ui rather than being excused in the test.

**Consequence.** Card GV24b, which brings dashboards to the terminal interface, must group by rule elsewhere.
