---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/twin.test.ts
  - packages/server/test/twin-ask.test.ts
  - biome.json
supersedes: none
---

**What.** The card puts the route's waiver test in `packages/core/test/unit/plane/twin.test.ts`; biome's `noRestrictedImports` rule (card TW5's review) refuses a core test that reaches `packages/server` by relative path, except the delegation invariant.

**Why.** Core's tests stay inside core.

**Result.** The 403 `unverified_actor` case, the in-process answer, the credentialed asker and the alike refusal over HTTP are in `packages/server/test/twin-ask.test.ts`; the core test keeps every other case and says where the route's are.

**Consequence.** The acceptance command's file still shows the grantee's evidence and the equal refusals; the server project shows the waiver refused.
