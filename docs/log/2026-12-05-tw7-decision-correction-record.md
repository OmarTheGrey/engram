---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW7
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/twin/slots-review.test.ts
  - packages/core/src/portable.ts
  - packages/core/src/twin/profile.ts
  - docs/decisions/0063-the-employee-twin.md
supersedes: none
---

**What.** A correction records the guess it corrected in its own provenance ref, `#corrects=<ids>` (`correctsOf`), set by the plane; the profile entry's `corrects`, the inspector and terminal screens and the export's portability reason show it, and both events' reasons name the link. Decided by the orchestrating session.

**Why.** The review asked that a correction say where it came from without a lineage link, which would make it ungrantable (card E2.15).

**Result.** The ref is the item's own field, kept on every version and in the bundle, the pattern card TW31 set with `#portability=`. A ref a writer forges can only add a false history to the writer's own fact; it raises no trust. Rejected: a side table (a migration for one field), and parsing event reasons at read.

**Consequence.** ADR 0063's amendment states decision 5 widened.
