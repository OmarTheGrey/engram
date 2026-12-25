---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/clearance.ts
  - packages/core/src/policy/load.ts
supersedes: none
---

**What.** Five readings the card left open. The filter is on when a policy sets `sensitivity.clearance` or `purposes.reach`; without clearance entries every reader reaches every category at `sensitive`, so a reach alone caps. A read with a purpose reads only the entries naming it. A policy without `categories` declares `general` alone. A reach applies its category's entries and its every-category entry, the lowest winning. The loader refuses a clearance for an unlisted purpose, and a reach is unique per purpose and category.

**Why.** Each keeps "a purpose can only lower" and fails closed: a purpose never borrows the no-purpose entries.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Consequence.** A policy grants each purpose its clearance explicitly.
