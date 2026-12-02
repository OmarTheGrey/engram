---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/receipt.test.ts
supersedes: none
---

**What.** Settled, for E9.14-4: the review's 13 surviving mutants were rebuilt from its descriptions, since its scratch folder was not kept, each targeted at the line it names.

**Why.** The coordinator asks for killed counts of the listed mutants.

**Result.** Where a check is backed by a later one (head, log id), its test asserts the check it stops at, so removing the check moves the failure and fails the test.

**Consequence.** A mutant the review applied differently from its description is not covered by this run.
