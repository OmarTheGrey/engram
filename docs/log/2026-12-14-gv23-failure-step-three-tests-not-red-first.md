---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV23
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/bench/guard-surfaces.test.ts
  - research/tests/test_guard_surfaces.py
  - packages/server/test/guard-spans.test.ts
supersedes: none
---

**What.** The card asks for each test to be seen failing first. Step 1's tests were (commit `GV23 Guard observability: the failing acceptance tests`: the span, route and command tests failed for want of the mapping, the route and the command). Step 3's tests, the surfaces harness's and its script's, were written beside the harness and the script, so they were never run against their absence.

**Why.** The harness's shape (the records the script reads) was settled while writing it.

**Result.** Both pass; neither was seen red.

**Consequence.** A reviewer should read them as written after the code, and check that each asserts behaviour (a loaded run writes no result; the seed fixes the order) rather than restating it.
