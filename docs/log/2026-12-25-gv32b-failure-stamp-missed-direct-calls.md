---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy-stamp.ts
  - packages/core/src/events.ts
  - packages/server/src/workspace.ts
  - packages/server/test/governance.test.ts
  - packages/server/test/noninterference-kit.ts
supersedes: none
---

**What.** The first build stamped `policy_sha256` only inside plane calls. Many routes call core with the workspace's deps instead: an offboarding, a keyed fact, a finding's or a hold's resolution, the background adoption. Their events named no policy.

**Why.** The acceptance test drove the plane alone, so it passed. The gap was found by reading the routes for `workspace.deps` before the gates.

**Result.** A test through `POST /twin/facts`, `/read` and `/erase` failed with four unnamed events. The opener now stamps the log handle as well (`stampHandle`), and a running plane call's stamp still wins. The noninterference kit's governed setup asserts, after every route of the table and every hidden act, that no event is unnamed.

**Consequence.** A new core act called with deps is covered without a change of its own.
