---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW61
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/noop-write-kind.test.ts
supersedes: none
---

**What.** The review of card TW61 found that the first pass let an agent demote the person's own fact for good.

**Why.** Under the twin profile Dana writes her fact (`user`, confirmed); her agent saves it again or changes only its confidence (`model`, card E2.15); her next save stayed `model`, since the floor was the least trusted kind any version had recorded. The profile showed it guessed, the portable export dropped it, and on main her save had restored `user`.

**Result.** Pinned in the acceptance test: after the fix her save is `user`, confirmed in the profile and `provided` in the export. On an item carrying her grant the agent's no-op is refused (`engram/write/grant`), the grant stays, and Sam reads the same item.

**Consequence.** The first-speaker rule (decision entry of the same day).
