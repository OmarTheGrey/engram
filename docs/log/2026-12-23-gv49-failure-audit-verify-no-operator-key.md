---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/audit.ts
  - packages/cli/test/audit.test.ts
  - packages/core/src/audit/report.ts
supersedes: none
---

**What.** The second review's probe P4: `engram audit export` and `verify` (and through them the MCP audit tools) opened the log without reading `ENGRAM_OPERATOR_KEY`. Under shred a fresh handle cannot open the wrapped digest key, so a rule 3 report failed after its person's offboarding, its text saying "give the operator key", which no flag or variable of the command took. The gap predates the card: before any offboarding the export also counted a facet-withheld item as visible, its sealed content unmatched.

**Why.** The two commands were written before card OKP gave surfaces the operator key, and nothing tested them under shred.

**Result.** Seen failing first: a CLI test under shred (write, facet withhold, checkpoint, viewer export, erase, verify). Both commands now open the log with the key as verify-receipt does; export refuses without it there.

**Consequence.** The failure text names the variable.
