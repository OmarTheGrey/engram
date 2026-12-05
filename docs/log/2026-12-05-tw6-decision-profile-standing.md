---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW6
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/profile.ts
  - packages/core/src/plane/origins.ts
  - packages/core/test/unit/twin/profile-review.test.ts
  - packages/cli/test/twin-profile.test.ts
supersedes: docs/log/2026-12-05-tw6-decision-profile-arrangement.md
---

**What.** How card TW6's profile stands and counts after its review; decided by the orchestrating session under the lead's words of 2026-12-05.

**Why.** A record dropped into the files store claiming `user` was shown "confirmed (import)"; ADR 0063, decision 4, counts an import only once the person accepts it.

**Result.** `standingOf(kind, origin)` reads the log, never the item: confirmed when the person wrote it through the plane or accepted it; adopted when a store adoption brought it and nobody accepted it; guessed for model and compaction content; external otherwise. The profile reads the person's scope and the person's own role, team and org items; the person's candidates wait apart; `omitted` (budget and read limit) is shown to all; what the budget left out and what others own are separate lists, the person's alone. Notes have their own heading.

**Consequence.** Card TW8 extends `standingOf`.
