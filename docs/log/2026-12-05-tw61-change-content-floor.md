---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW61
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/oracle.ts
  - packages/core/src/dogfood.ts
  - packages/core/test/unit/plane/noop-write-kind.test.ts
  - packages/core/test/property/content-kind.test.ts
  - "make test-one T=packages/core/test/unit/plane/noop-write-kind.test.ts"
  - "make test-invariants"
supersedes: none
---

**What.** For card TW61, `Plane.write` lowers a version's kind to the least trusted kind recorded for its content on the id (`contentFloor`, `withContentFloor`) before the gate; `contentKindProblem` and `violations.provenance` follow.

**Why.** Card TW5's review: a person's unchanged write recorded her agent's text as hers.

**Result.** Before: the replay left the agent's text active as `user`. After: `model`; a re-save into a role is refused. Dropping the floor fails 7 acceptance cases and the property.

Pilot-run code edited: `packages/core/src/plane/write.ts`; `oracle.ts` and `dogfood.ts` are not in core's index.

Registered bytes: 28 MANIFEST rows whose scripts reach `Plane.write` rerun by their scripts, each sha256 unchanged, the gate mutation audit (`842da604...`) included; zero-call replays of L3, D2, D3, B6 and `make bench BENCH=gatemem` pass.

**Consequence.** Report formats 8 and 9.
