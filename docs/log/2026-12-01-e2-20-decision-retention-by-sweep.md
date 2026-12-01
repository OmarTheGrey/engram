---
date: 2026-12-01
author: claude-agent
type: decision
card: E2.20
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - packages/core/test/unit/policy/cases.test.ts
supersedes: docs/log/2026-12-01-e2-20-decision-budget-where-writable.md
---

**What.** Retention is compared by what a sweep leaves active, whatever the write rule admits. Where the ceiling's rule evicts, the candidate needs the same eviction, the same ttl, the same protect_trusted and a budget no larger. Elsewhere a ttl is no longer.

**Why.** The superseded entry was wrong: "That bounds eviction, not reads" is false. An evicted item is retired, and the read filter admits only active items, so a budget bounds reads of items already held, including a forbidden class's items from before a policy change (review E2.20-7). A sweep keeps the first items of one order, so another order, ttl or protect setting may keep one the ceiling evicts (E2.20-3, -8).

**Result.** Medium and strict are not within permissive, and strict is not within medium, on retention alone. Each check fails a unit case on the old code.

**Consequence.** h1-policy-cases moves: three pairs from within to not within.
