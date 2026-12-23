---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/audit.ts
  - packages/core/src/receipt.ts
  - docs/tasks/GV49.md
  - docs/decisions/0010-retention-retires.md
  - docs/log/2026-12-23-gv49-decision-erase-clause-signal-kept.md
supersedes: none
---

**What.** The final review passed the card; six non-blocking points remain.

**Why.** (1) Base drift, settled at merge. (2) audit.ts `openExisting`: `audit verify` and `ropa` on a log needing the operator key go on without ENGRAM_OPERATOR_KEY, and a rule 3 recount then fails with a count difference not naming it. (3) A whole-log `engram audit export` of a shredding or wrapped-key log is now refused without the key; AGENTS.md's ENGRAM_OPERATOR_KEY line does not name the audit commands. (4) GV49.md's Paths omit audit.ts, receipt.ts and ADRs 0010 and 0051; the ADR 0010 file lacks a trailing newline. (5) Kept by decision: co-members reading erase events can tell a facet withhold was once set. (6) The receipt test was written after its fix.

**Result.** Recorded at merge.

**Consequence.** A later Govern card takes (2) to (4); (5) and (6) need nothing.