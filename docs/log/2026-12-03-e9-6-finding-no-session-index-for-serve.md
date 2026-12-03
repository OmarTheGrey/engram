---
date: 2026-12-03
author: claude-agent
type: finding
card: E9.6
chapter: limitations
pillar: distill
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/core/src/distill/validate.ts
supersedes: none
---

**What.** `openWorkspace` gives the plane no session index (`distillTasks`), so on a workspace `engram serve` opens, admitting a distilled candidate is refused under `engram/promote/replay-split` ("the plane holds no session index").

**Why.** Found wiring the fixture: only the runner and tests inject card D1's index.

**Result.** The screens work on the fixture, which injects it; on a served workspace the gate refuses with that reason, shown on the page.

**Consequence.** A backlog row: a session index flag or setting for the shared opener.
