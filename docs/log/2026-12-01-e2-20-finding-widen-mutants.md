---
date: 2026-12-01
author: claude-agent
type: finding
card: E2.20
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/diff.ts
  - packages/core/test/property/ceiling.test.ts
  - packages/core/test/unit/policy/cases.test.ts
supersedes: none
---

**What.** The mutation check of ceilingWidenings, rerun after the verification fixes: each of its 38 `widen(` calls replaced in turn by a defined no-op, then the unit file and the property run. A kill needs an AssertionError, and the killing file is named.

**Why.** The first check counted parse errors as kills (docs/log/2026-12-01-e2-20-failure-mutation-substitution.md).

**Result.** All 38 are killed: 35 by both files, 3 by the unit file alone. The three are or_review added, an owner route added where the ceiling has none, and a weaker safety scan. No property decider reads the safety scan; an owner route over no route is no more open to the route decider; and no draw had an or_review flip decide a promotion alone. The verifier's run before the fixes agreed on the same three.

**Consequence.** Those three checks rest on their unit cases. A property decider for them is open work, not done here.
