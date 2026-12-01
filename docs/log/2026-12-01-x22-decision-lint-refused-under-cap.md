---
date: 2026-12-01
author: claude-agent
type: decision
card: X22
chapter: design
pillar: research
hypothesis: none
evidence:
  - packages/runner/scripts/run.ts
  - docs/tasks/backlog.md
supersedes: docs/log/2026-12-01-x22-decision-exit-code-and-scope.md
---

**What.** A live lint or fault-set run is refused under a cap, exit 2, until it is checked per call and records its spend as it goes; without a cap it runs as before, and with a spend root set it says it is not recorded there. A pause still exits 4, a ceiling 3, a refusal 2; only live runs are checked or recorded.

**Why.** Review finding X22-3: a lint run writes its usage once at its end, so a start check could be passed by its whole size and a crash would lose its spend. Refusal is the simplest safe option the orchestrator named; a per-call check needs the lint runners' loops changed.

**Result.** The spawned test "a live lint run under a cap is refused, exit 2".

**Consequence.** Backlog row "The spend cap for live lint runs": card PC8 needs that check before H3's live lint pilot.
