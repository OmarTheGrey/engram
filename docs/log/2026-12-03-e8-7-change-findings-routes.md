---
date: 2026-12-03
author: claude-agent
type: change
card: E8.7
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/server/src/contract.ts
  - packages/server/src/app.ts
  - packages/server/test/findings.test.ts
  - packages/server/test/contract.test.ts
  - packages/server/test/leakage.test.ts
  - sdk/openapi.json
supersedes: none
---

**What.** Two routes, `POST /api/v1/findings` and `POST /api/v1/findings/resolve`, their contract shapes (`OpenFinding`, `FindingsResponse`, `FindingAction`, `ResolveFindingRequest`, `ResolveFindingResponse`), a 404 for UnknownFindingError, probes in the leakage suite, and `make api`.

**Why.** The inspector calls only the generated client (ADR 0027), and no route served findings.

**Result.** The route tests pass 8 of 8 (`make test-one T=packages/server/test/findings.test.ts`), the contract suite 52 of 52 with both routes hit, and the leakage suite 13 of 13 with no leak.

**Consequence.** The leakage row moved (its measurement entry).
