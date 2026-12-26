---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/App.tsx
  - packages/ui/src/console/parts.tsx
  - packages/ui/src/govern-data.ts
  - test/e2e/govern-review.e2e.test.ts
supersedes: none
---

**What.** A deep link to the latency or withheld page kept an error after the key was typed, and the overview called every missing statistic the operator's to see, a stopped server included.

**Why.** Those two pages need no viewer, so they mounted before the session was known, asked without a key and kept the 401. A call's failures were told apart by two statuses only.

**Result.** No page mounts before the session is known. Five reasons are told apart on every panel and figure: the server needs a key, the viewer may not see it, this server does not answer it, the server is down, it failed.

**Consequence.** A page asks for its next step per reason; card GV24b's pages take the same states.
