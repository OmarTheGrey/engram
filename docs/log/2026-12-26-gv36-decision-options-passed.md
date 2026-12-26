---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV36
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/XXXX-the-gateway.md
  - packages/gateway/src/app.ts
supersedes: docs/log/2026-12-26-gv36-decision-gateway-adr.md
---

**What.** ADR XXXX is corrected: what `engram serve` gives the server's app, the gateway must give it too.

**Why.** The first entry said a later card's work on `POST /guard` reaches the gateway without a change to it. That holds for the route, not for an option passed when the app or the workspace is built.

**Result.** Found in the trial rebase: card GV22's admission control and card GV32b's governance record would both have been absent, with no conflict and no failing test.

**Consequence.** Both are passed and tested on the stacked base; card GV21's lease follows.
