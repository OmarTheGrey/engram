---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV9
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - packages/core/src/events.ts
  - docs/decisions/0002-schema-and-generated-contracts.md
supersedes: none
---

**What.** A record is written at the lowest version that holds it: a label needs version 2, an event is at least its item's version, and `appendEvent` raises a labelled item and its event. Every record without a label stays version 1. This narrows the card's "write 2". Reports about the log (audit report, record of processing, receipt) stay 1; the health answer and the OpenAPI version say 2.

**Why.** Writing 2 everywhere would have moved every stored byte that fixtures, cassettes, session goldens and results rows pin, against the card's own guard (no key moves). The lead's words of 2026-12-23: "strive for making the whole product holistically perfect".

**Result.** Unlabelled writes are byte for byte as before (schema-v2.test.ts, second test); a version 1 record carrying a label is refused by zod and JSON Schema.

**Consequence.** A reader must accept 1 and 2; every reader in the repository does.