---
date: 2026-12-01
author: claude-agent
type: failure
card: E2.20
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - packages/core/test/property/ceiling.test.ts
  - packages/core/test/unit/policy/cases.test.ts
supersedes: none
---

**What.** An independent review (E2.20-1 to -4, -6 to -8, -10) found `policy diff` passing candidates the plane decides more openly on. Its misses: a lower replay_n; a scope route under a level route; manual eviction; drift thresholds under lints; the floor over a source opt-out; budgets of a forbidden class; protect_trusted beside a budget.

**Why.** The ceiling was proved only against the write gate and the read filter. Promotion, routes, retention and drift were compared by fields with no decider behind them, and six checks had no test.

**Result.** Each is now a check with a unit case that fails on the pre-review diff.ts (16 of 72 cases failed there). The property gained sweep, landing, promotion, admission, route and drift deciders, and fails on 18 dimensions against the old code. All 37 widen calls are killed.

**Consequence.** Three preset pairs are no longer within (docs/log/2026-12-01-e2-20-finding-presets-not-nested.md).
