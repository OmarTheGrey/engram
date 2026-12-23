---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/audit.ts
  - packages/core/src/audit/report.ts
  - packages/cli/test/audit.test.ts
  - packages/core/src/receipt.ts
  - packages/core/test/unit/receipt.test.ts
  - docs/decisions/0010-retention-retires.md
  - docs/decisions/0051-crypto-shredded-erasure.md
  - docs/tasks/GV49.md
  - AGENTS.md
supersedes: none
---

**What.** Item 9: `engram audit verify` exits 2 naming `ENGRAM_OPERATOR_KEY` when the log holds wrapped keys, or a viewer's report counted by rule 3 meets a shredding policy, and none is named (core's `statedCounting` reads the rule first); ropa adds a note. AGENTS.md's line names the audit commands; GV49's Paths completed; ADR 0010's trailing newline. Item 10: `labelledErased` treats a redacted pre-genesis body at schema version 2 as labelled; the sealing-store case pinned; ADR 0010 names the label; ADR 0051 decision 2 reworded.

**Why.** GV49's and GV9's final reviews.

**Result.** The new receipt cases fail without the change. Pilot-run code edited: `receipt.ts`. Registered bytes: h1-audit-report d5038406 and h3-erasure-receipt 1c595a12 reran, unchanged.

**Consequence.** A keyless verify no longer reads as an edited log.
