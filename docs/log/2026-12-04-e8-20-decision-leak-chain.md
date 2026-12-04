---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/leakage.test.ts
  - research/configs/leakage.json
supersedes: none
---

**What.** The HTTP leak suite's workspace now keeps the log's hash chain (`keepLogChain`), and the three new routes are probed: the subject export as the probe and as dana (refused), an offboarding of dana's scope (denied to every probe), and the audit statement.

**Why.** Every workspace a surface opens keeps the chain; without it the audit route answers only 400, which the suite rightly refuses as unreached.

**Result.** No probe leaks; the server project passes.

**Consequence.** The proof-of-concept row `research/results/h1-leakage.json` counts probes per route, so it moves; it is rerun once in Phase B, after the MCP tools move it again.
