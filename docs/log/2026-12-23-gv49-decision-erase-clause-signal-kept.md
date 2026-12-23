---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/facet-commit.ts
  - packages/core/src/plane/offboard.ts
supersedes: none
---

**What.** Two non-blocking points of the second review, left as they are. The erase-reason clause still appears only for a person who ever set a facet withhold, so co-members who see her erase events learn she once used one. Committing for every person-scope erasure on a keyed log would remove that signal but change every keyed offboarding's erase reason. And the read of her allowed gate events at offboarding stays: it is one seek on the events' actor index, off the guard path, run once per offboarding.

**Why.** Changing every keyed erase reason moves pilot-run bytes and the erasure-residue rows for a signal that tells co-members of an act, not its content; the lead's delegation of 2026-12-03 covers the choice.

**Result.** Recorded in `facet-commit.ts`'s header and ADR 0010's amendment.

**Consequence.** A later card may commit for every erasure if the signal matters.
