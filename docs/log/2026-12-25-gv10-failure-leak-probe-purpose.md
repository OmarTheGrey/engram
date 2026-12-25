---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/leakage.test.ts
  - research/results/h1-leakage.json
supersedes: none
---

**What.** The first fix pass added `purpose` to POST /explain-absent but no leak-suite probe sending it, though the card asks for a probe per new parameter. The second review noted it; the noninterference kit already covered the route with a purpose.

**Why.** Nothing tied the probes to the request schemas, so a new optional field on a route with a probe passed the coverage check.

**Result.** A test now lists every route whose request takes `purpose` (read, read by id, guard, explain-absent) and requires a probe of each to send one; it failed on explain-absent, then passed once the probe (every canary id and the never-held one, refused alike with 400 under medium) was added. The leak suite passes, 20 tests; h1-leakage rerun (its measurement entry).

**Consequence.** A route that gains a purpose without a probe fails the suite.
