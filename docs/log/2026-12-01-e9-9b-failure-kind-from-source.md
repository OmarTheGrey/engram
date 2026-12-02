---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.9b
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/owner-accepts.test.ts
  - "make test-one T=packages/core/test/unit/plane/owner-accepts.test.ts"
supersedes: none
---

**What.** The first run of the new tests failed nine cases for the wrong reason: the `tool` and `document` items landed with provenance kind `user`.

**Why.** The tests wrote them as Dana with source `user`, and the plane records the writer's source as the kind, whatever the item claims.

**Result.** Writing each through a surface of its kind (`{ ...dana, source: kind }`) fixed it; the run then failed only the three owner refusals, the finding F1 reproduced: the owner's acceptance was allowed.

**Consequence.** None beyond the test helper.
