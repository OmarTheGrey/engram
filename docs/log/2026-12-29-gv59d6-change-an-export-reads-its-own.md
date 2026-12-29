---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/portable.ts
  - packages/core/src/plane/export.ts
  - packages/core/test/property/export-reads.test.ts
  - "make speed ENTRY=\"plane/export\""
supersedes: none
---

**What.** An export reads the exporter's items and the events that name them, by their indexes, and the subject access report the subject's own events.

**Why.** Both read and parsed every event of the log, so a person's export grew with what everyone else did.

**Result.** A portable export of the baseline's person went from 2.8 to 1.1 seconds, the subject export from 2.5 to 1.5. The answers are byte for byte what the whole log gives, for each person of generated logs with grants, promotions, reads and an offboarding, on both backends, and thirty more items and reads of another person add no row to what an export reads.

**Consequence.** The subject access report still goes over every item, since any may derive from the subject's: an index of lineages would end that, and needs a migration.
