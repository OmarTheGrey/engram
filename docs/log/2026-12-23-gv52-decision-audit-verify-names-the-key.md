---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/audit.ts
  - packages/cli/test/audit.test.ts
supersedes: none
---

**What.** `engram audit verify` on a log that needs the operator key, with ENGRAM_OPERATOR_KEY naming none, still runs; a failed counts check then names the key in its detail, and a note says the recount could not open what the log sealed, whatever the verdict.

**Why.** Card GV49's final review, point 2. Refusing, as `audit export` does, would stop a verifier who holds the report, the public key and the log but not the operator's key from checking the envelope, signature, chain, head and checkpoint, which need no key. Only a viewer's recount over a facet withhold reads sealed content. Before any offboarding the count differed with "the log was edited, or another policy or viewer is given".

**Result.** The verdict is unchanged (FAILED, exit 1); the words say why. `audit ropa` counts by class and status and needs no key: tested.

**Consequence.** AGENTS.md's ENGRAM_OPERATOR_KEY line names the audit commands.
