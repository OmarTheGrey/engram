---
date: 2026-12-01
author: claude-agent
type: change
card: KITSRC
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/kit/src/index.ts
  - packages/kit/test/kit.test.ts
  - packages/kit/test/conformance/suite.ts
  - packages/kit/test/conformance/subjects.ts
  - packages/kit/README.md
supersedes: none
---

**What.** A kit on `@engram/kit` asks `GET /api/v1/viewer` once before its first call and makes no call when a server answering for a credential names a source other than `model` or an actor other than the kit's; an answer without `credential` is refused too.

**Why.** The lead's answer "Kit refuses non-model keys" (ADRs 0047 and 0042, amendments of 2026-12-01): a user-sourced key made a framework's writes `user`.

**Result.** `ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/kit`: 34 passed, nine new kit tests and one conformance case, red before the check. `@engram/ai-sdk`: 20 passed, inheriting the case. Six mutants of the check each killed. A new broken adapter, one writing around the kit, fails the case.

**Consequence.** Every adapter on the kit inherits the refusal; the README no longer asks users to pick the key by hand.
