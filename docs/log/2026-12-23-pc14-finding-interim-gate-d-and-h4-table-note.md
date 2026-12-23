---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: PC14
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - research/configs/interim/manifest.json
  - research/tests/test_interim_tier.py
  - research/configs/h4-table.json
  - packages/runner/src/interim.ts
supersedes: none
---

**What.** Three things met. The interim manifest's schema took only H1 to H5, so E1's copies needed the experiments E1 to E9 allowed. Gate D's interim requests move from 3,539 to 4,871 to 4,538 to 7,202 with E1's 999 to 2,331, the figures the registration's interim amendment gives; the test that pins gate D now adds them. And `research/configs/h4-table.json` said card PC14 would add E1's C4 rows to H4's sessions file; they go to their own file, `.engram/runs/e1-sessions.jsonl`, and the note says so (prose only, outside the freeze's hash).

**Why.** Each surfaced when the tests ran against the new copies.

**Result.** The vitest and pytest checks of the manifest pass; gate C is unchanged.

**Consequence.** Card PC19 adds the other arms' copies against the same schema.
