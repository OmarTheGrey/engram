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
  - packages/core/src/audit/report.ts
  - packages/cli/src/audit.ts
  - packages/core/src/receipt.ts
supersedes: none
---

**What.** The second review's recommendations, adopted. Rule 3 takes the commitment path only for an item an erasure event after the head took (`readFacetCommitments` returns those ids, reading a commitment only from an erasure's event); every other item is judged by its content. An offboarding commits a copy's facet only when its person ever withheld that facet, none otherwise. Audit export and verify open the log with the operator key; export refuses a log that needs one and has none, as the shared opener does.

**Why.** The lead's delegation of 2026-12-03: "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me". An export signs counts it cannot compute without the key.

**Result.** The earlier entry's "under redaction and shred" now holds on every shipped verify surface given the key.

**Consequence.** A whole-log export of a shredding log needs the key too.
