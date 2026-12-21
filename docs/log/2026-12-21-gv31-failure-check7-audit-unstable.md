---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/audit/report.ts
  - packages/core/test/unit/audit/report.test.ts
supersedes: none
---

**What.** The sixth pass broke verification of a viewer's signed audit report. The recount read the withhold side table and the items as they stood at verify time, not at the report's head. So when dana released a withhold after a co-member's export, verify said FAILED (counts), "the log was edited". A withhold set after the export did the same. The new counting rule also broke every viewer report signed before it, withhold or not: moves out are now counted.

**Why.** I gave the audit the timeline's predicate without noticing that a signed report must recount to the same answer forever, while the timeline is a live view.

**Result.** Fixed in the seventh pass: the recount uses the log as it stood at the head, and the counting rule is versioned.

**Consequence.** Anything that is signed and later recounted must read only the log up to its head.
