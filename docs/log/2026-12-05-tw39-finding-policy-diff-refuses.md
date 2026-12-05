---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW39
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - packages/core/test/unit/policy/load-options.test.ts
supersedes: none
---

**What.** The card's step 1 asks that `policyDiff` list each block, but `policyDiff` refuses any policy the loader would refuse (`refuseUnloadable`, review E2.20-9), so it refuses a policy setting one of these options, naming the card.

**Why.** Diffing what the plane does not decide by would show a change that changes nothing.

**Result.** `structuralChanges`, the tree `policyDiff` compares, lists each block (added, removed, and each field changed, lists as sets); `policyDiff` refuses a candidate or ceiling that sets one. Both are tested. `ceilingWidenings` has no rule for the blocks.

**Consequence.** TW8, TW20, TW28 and TW42 each add their option's widening rule to `ceilingWidenings` when they lift the refusal (a candidate allowing delegated confirmation, dropping a forbid level, adding a completer or raising the threshold is more open).
