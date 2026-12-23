---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/audit/report.ts
  - packages/core/src/log/facet-commit.ts
  - packages/core/test/unit/audit/report.test.ts
supersedes: none
---

**What.** The second review's probe P1: rule 3 decided that an offboarding after the report's head had erased an item by its content alone (`isRedactedContent`). A note whose words are the redaction marker, `[erased]` (or the procedural form), under a live facet withhold and with no offboarding at all, made a co-member's report fail at counts for good, with an explanation naming an offboarding and an operator key that did not exist. Her agent could do the same.

**Why.** The fix pass took the redacted content as the sign of an erasure. Model and user content may hold any words, the marker's included.

**Result.** Seen failing first: the new core test, on SQLite and Postgres, keyed and not. It passes once erasures are read from the log's erasure events after the head.

**Consequence.** No decision in the audit path reads content as a sign of erasure.
