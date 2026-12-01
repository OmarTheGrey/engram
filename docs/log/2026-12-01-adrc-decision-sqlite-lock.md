---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0007-write-gate-and-source-isolation.md
  - docs/decisions/0024-db-backends-synchronous-contract.md
  - packages/core/src/db/sqlite.ts
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0007 gains an amendment (AM6) naming ADR 0024's sentence that writers on one SQLite file are not serialised: card E2.6's amendment supersedes it, once accepted.

**Why.** Pair L5: card E2.6 superseded limit finding N2 but did not name ADR 0024's sentence, which still says ADR 0007 keeps saying so.

**Result.** The code orders writers across handles with `BEGIN IMMEDIATE`. Card E2.6's amendment still awaits the lead's acceptance.

**Consequence.** Until it is accepted, ADR 0024's sentence describes the state before card E2.6.
