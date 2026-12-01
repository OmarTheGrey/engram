---
date: 2026-12-01
author: claude-agent
type: finding
card: E2.16
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/oracle.ts
  - packages/core/src/policy/secrets.ts
supersedes: none
---

**What.** Verification note N2. When a guard rule throws, `contentGuard` holds the write (fail closed is a hold, ADR 0039, decision 6), even under block. `guardOutcome` would say deny there.

**Why.** The oracle reads the stage as a floor of two forms. It does not model a rule's failure, as it does not model the scan limit.

**Result.** Unreachable today: no rule throws on generated content, so the invariant cannot fail falsely. The oracle's header names the scan limit as unread but not a rule's failure.

**Consequence.** A card that injects failing rules into the property test must teach `guardOutcome` that a throwing rule holds. The oracle file is lead-owned, so that is a sentence for the next change to it.
