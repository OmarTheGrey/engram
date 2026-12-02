---
date: 2026-12-02
author: claude-agent
type: failure
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/crypto/rotate.test.ts
supersedes: none
---

**What.** After the rule id moved from `rotate.ts` to `keys.ts`, the rotation test still imported it from `rotate.ts` and read `undefined`, failing 2 tests.

**Why.** `keys.ts` needs the id for `retiredOperatorKeys` and `rotate.ts` imports `keys.ts`, so the constant moved and is no longer exported twice.

**Result.** The test imports it from `keys.ts`; 110 crypto tests pass.

**Consequence.** Nothing.
