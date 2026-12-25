---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/portable.ts
  - packages/core/src/plane/confirm.ts
  - docs/tasks/GV52.md
supersedes: none
---

**What.** Card GV52's row 48 (gv9-finding-label-laundering), this card's part: an import (`importedWrite`, a bundle row's label read by `bundleSource`) and a confirmed guess (`statementOf`) keep the label, level and category, as a schema version 2 record. The downgrade rule, that an update or a copy may not lower or drop a label without a labeller's or owner's act, is left to card GV11, whose monotone rule, lineage copies and fingerprint store it is.

**Why.** Carrying a field through a copy is this card's read rule made whole; deciding who may lower a label is a gate rule card GV11 owns.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Consequence.** A confirmed profile fact (`writeFact`) does not carry the label yet; card GV11.
