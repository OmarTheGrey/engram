---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/facet-commit.ts
  - packages/core/src/audit/report.ts
  - packages/core/src/receipt.ts
  - packages/cli/src/audit.ts
  - packages/core/test/unit/audit/report.test.ts
  - packages/core/test/unit/receipt.test.ts
  - packages/cli/test/audit.test.ts
  - docs/decisions/0010-retention-retires.md
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** The second review's three blocking findings closed: rule 3 reads erasures from the log, never from content (P1); an erased copy commits only a facet its person withheld, the residue named in ADR 0010's and ADR 0051's amendments and in the receipt's limits; AGENTS.md and CLAUDE.md reworded. Non-blocking: audit export and verify read `ENGRAM_OPERATOR_KEY` (P4), the failure text names it, the bounded gate read and the erase-clause signal recorded as a decision. Rebased on post-dogfood (PC14).

**Why.** The second independent review of card GV49.

**Result.** Pilot-run code edited: none in this pass (offboard.ts untouched; facet-commit.ts changes the clause's committed value only for a person who withheld a facet). Registered bytes: no fixture holds a facet withhold; the audit-report and leakage rows rerun by their scripts; the fixture replays not rerun, no file on their path changed.

**Consequence.** Receipts of such offboardings gain one limit line.
