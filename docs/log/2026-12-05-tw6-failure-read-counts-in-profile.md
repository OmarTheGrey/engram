---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW6
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/twin/profile.test.ts
  - packages/cli/test/parity.test.ts
  - packages/server/src/contract.ts
supersedes: none
---

**What.** Putting the read's reason and filtered count inside the profile record broke the card's acceptance test.

**Why.** The CLI's parity suite requires every answer to report the read event's shown reason; the first fix added `reason`, `policy_id` and `filtered` to `TwinProfile`.

**Result.** The acceptance test's case "asking about a person with nothing shared answers as asking about no one" failed: the read's counts cover every scope the reader reaches, so a colleague's profile of an unrelated person carried the counts of what other people had granted it. The profile record went back to the person's scope alone, and the route answers the read's `event` and `filtered` beside it (`readTwinProfile`), as `/read` answers them. The acceptance test was not edited.

**Consequence.** A surface shows read-level counts as the read's, never as the profile's.
