---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
supersedes: none
---

**What.** Settled, for E9.14-9: a target's sealed flag is compared with the store given, beside its history, at the targets check.

**Why.** A receipt could state a sealed store's limit for an unsealed one.

**Result.** Without a store given, the flag stays the issuer's word, and the store check is unchecked anyway.

**Consequence.** Nothing.
