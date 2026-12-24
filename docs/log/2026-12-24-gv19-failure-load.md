---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/core/test/property/cedar.test.ts
  - packages/core/test/unit/log/attestations.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/test/bench/guard-harness.test.ts
supersedes: none
---

**What.** In the full core project run, with other agents on the machine, five files failed on time alone: the gitleaks admission timing, the generated Cedar policies, an attestation test on Postgres (each over 30 s), the guard plans' ANALYZE on Postgres (cancelled at 30 s), and the guard harness (a 300 s Postgres run and a send lag of 26.4 ms over its 25).

**Why.** Load: each is a wall-clock bound.

**Result.** Run alone, all five pass (320 tests in the first four files, 33 in the harness), with the card's changes in place.

**Consequence.** None for the card.