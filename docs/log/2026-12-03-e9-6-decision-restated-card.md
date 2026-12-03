---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.6
chapter: design
pillar: distill
hypothesis: none
evidence:
  - docs/tasks/E9.6.md
supersedes: none
---

**What.** Card E9.6's file is restated: its Files (`ui/`) and Acceptance ("admit from the UI writes a promote event") were roadmap v1's, and the card now names core, server, view, runner and fixture paths too.

**Why.** No route serves the procedure queue or carries a replay, and the fixture of D2's candidates with D3's replays does not exist. The round's addendum lets a UI card add a route and its core call, with logic in core (rule 1) and shared view logic in `packages/view`.

**Result.** The restated card keeps the goal and the acceptance and names its Playwright test, `make api-check` and the server's route tests; the TUI's screen and a session index for `engram serve` are out of scope, each a backlog row.

**Consequence.** The pull request touches the packages the card file lists, nothing else.
