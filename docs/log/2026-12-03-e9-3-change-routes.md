---
date: 2026-12-03
author: claude-agent
type: change
card: E9.3
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/server/src/contract.ts
  - packages/server/test/knowledge.test.ts
  - packages/server/test/contract.test.ts
  - make api-check
supersedes: none
---

**What.** Four routes: `POST /knowledge/sources`, `/knowledge/lineage`, `/knowledge/conflicts` and `/knowledge/conflicts/resolve`, their contract shapes in the OpenAPI document and the generated clients (`make api`).

**Why.** The inspector calls only the generated client (ADR 0027); each route only calls core.

**Result.** 5 route tests pass (lineage with own reads only, an outsider and an unknown ref alike, the supersede and its 404s with one message, a malformed resolution 400); the contract suite's 53 tests pass with the four routes hit; `make api-check` exits 0.

**Consequence.** The leakage suite probes them (a measurement entry).
