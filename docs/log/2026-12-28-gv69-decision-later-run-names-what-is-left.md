---
date: 2026-12-28
author: claude-orchestrator
type: decision
card: GV69
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/erasures.ts
  - docs/decisions/0010-retention-retires.md
supersedes: none
---

**What.** Every later offboarding of a person names the records earlier ones left or did not find, whether or not those made their report, in the same two lists as its own.

**Why.** Some who met the fault have run again already, and that run's report closed the first; a rule for unreported erasures alone would miss them. Existing lists reach every surface without a new field, and a zero beside a file that is there would mislead.

**Result.** The store is read again at each ref. A record gone since is listed as not found, never as proven deleted, unless adoption deleted it.

**Consequence.** Nothing more is deleted by the later run: the refusal was for good, and a record found again is adoption's to delete, as before.
