---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.9b
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - packages/core/src/policy/promotion.ts
  - packages/core/src/oracle.ts
supersedes: none
---

**What.** Review finding E99B-5: a grant counts as live whatever its class and mode, so a grant that can never admit a read (another class) still refuses the owner.

**Why.** The card says "live grant", the guard rule of review E99-2 reads it so, and the plane and the oracle agree character for character. Filtering by class would make the rule depend on the read filter's grant rules and narrow a refusal, for a grant the owner can simply remove.

**Result.** One sentence in ADR 0049's amendment of 2026-12-02. No code changed.

**Consequence.** Over-strict, never a leak.
