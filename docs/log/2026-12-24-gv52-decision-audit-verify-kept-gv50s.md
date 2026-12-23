---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/audit.ts
  - packages/cli/test/audit.test.ts
  - docs/tasks/GV50.md
supersedes: docs/log/2026-12-23-gv52-decision-audit-verify-names-the-key.md
---

**What.** `engram audit verify` on a log that needs the operator key, with ENGRAM_OPERATOR_KEY naming none, keeps GV50's behaviour (#357, item 9): refused, exit 2, naming the variable, for a log holding wrapped keys or a viewer's report counted by rule 3 under shred. This card's choice, to run on and name the key beside a count that differs, was dropped at the rebase, with its test.

**Why.** GV50 merged first and was reviewed. Its refusal also stops a verifier without the key from checking the envelope, signature, chain and checkpoint, which need none; that trade-off is recorded for a later card in this card's finding on its final reviews.

**Result.** audit.test.ts passes on the rebased head as GV50 wrote it.

**Consequence.** AGENTS.md's ENGRAM_OPERATOR_KEY line is GV50's.
