---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/rollup.test.ts
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
supersedes: none
---

**What.** The builder's decision, ADR 0038's amendment, `docs/architecture.md`, AGENTS.md and the skill said a rollup changes only the reason text and every count reads as before. That was false for every reader that parses a stored read reason.

**Why.** The claim was argued from the columns and `read_counts`, and the property checked only those; no one searched for consumers of the reason parsers before writing it.

**Result.** Reviewed and fixed in this pass: the keep rule, the property extended to the reports, and the documents corrected to say the reason's own counts are read from the file.

**Consequence.** A cut that rewrites any stored field starts from a search for that field's readers.
