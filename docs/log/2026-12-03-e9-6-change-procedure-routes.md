---
date: 2026-12-03
author: claude-agent
type: change
card: E9.6
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/server/src/contract.ts
  - packages/server/src/app.ts
  - packages/server/test/procedures.test.ts
  - make test-one T=packages/server/test/procedures.test.ts
  - make api-check
supersedes: none
---

**What.** Three routes: `POST /procedures` (the queue), `POST /procedures/check` (a replay's counts and the gate's decision, no event) and `POST /procedures/admit` (Plane.promote with the replay); `make api` regenerated `sdk/` and `packages/ui/src/api/`.

**Why.** The inspector calls only the generated client, and no route served the queue or carried a replay.

**Result.** 7 route tests on the fixture workspace pass, and the contract test's every-route check (52 tests). Admission under `--insecure-loopback` answers 403 `unverified_actor` with no event; on a server with credentials the key's actor admits, its source the key's. Mutation: disabling the guard fails the waiver test.

**Consequence.** The leakage suite probes the three routes; its row moved (`measurement-leakage-row`).
