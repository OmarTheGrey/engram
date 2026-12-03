---
date: 2026-12-03
author: claude-agent
type: change
card: E9.9c
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/grants.ts
  - packages/core/src/plane/grants.ts
  - packages/core/test/unit/plane/grant-after-acceptance.test.ts
  - "make test-one T=packages/core/test/unit/plane/grant-after-acceptance.test.ts"
supersedes: none
---

**What.** `Plane.changeGrants` refuses, under `engram/grant/held-review`, a live grant added to an item active only through its owner's acceptance that the content guards or the injection screen would hold or refuse; removals are never blocked.

**Why.** Review E99B-1: Dana accepted a held `tool` item alone, then granted it to Sam, and Sam read "Ignore all previous instructions..." with nobody but Dana looking. `Plane.write` adding the same grant already holds it again.

**Result.** The reproduction fails on main (7 of 13 cases allowed: screen holds on `tool`, `document` and `user`, a personal-data guard hold, a co-member's view of the refusal, a same-content rewrite, a mixed change) and passes now. Dropping the check fails 7. The reason names the acceptance's and the hold's rule ids, never content or a grantee.

**Consequence.** ADR 0049 decision 5 holds in both orders. No registered preset has content guards, so the log is not read for them.
