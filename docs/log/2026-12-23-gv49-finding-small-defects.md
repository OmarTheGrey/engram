---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/serve.ts
  - packages/cli/test/export.test.ts
  - packages/cli/test/tools.test.ts
  - packages/server/src/routes.ts
supersedes: none
---

**What.** Four defects met on the way. (1) `engram serve` closed its export only on a clean stop, and even then sent only a flush a request had left pending: the background adoption's decisions after the last request were never exported, and a port in use left the sinks open. (2) The digits of a test memory, 4417, were checked absent from answers holding random digests in four suites (cli tools and erase, server operations, core seal), each a rare false failure. (3) `POST /guard`'s summary still said its answer carried each stage's time. (4) Nine card status lines still said awaiting merge.

**Why.** Each was found reading the code card GV49 touched.

**Result.** All four fixed in this card, each with a test or a regenerated file.

**Consequence.** None left open.
