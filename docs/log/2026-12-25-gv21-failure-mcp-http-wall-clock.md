---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp.ts
  - packages/cli/test/supersede.test.ts
  - packages/mcp/src/transports.ts
supersedes: none
---

**What.** `every authenticated session lists memory_supersede` failed in every run after 12:00 UTC on 2026-12-25, with no code of its path changed by this card.

**Why.** The test's API key expires at that moment. `engram mcp --http` never gave the transport the CLI's clock, so keys were judged at the wall clock while everything else in the test ran at the injected one (rule 6's spirit: an injected clock, `docs/conventions/testing.md`).

**Result.** `mcp.ts` passes `io.now` to the transport; the test passes with its date unchanged. In use the clock is the wall clock as before.

**Consequence.** Every branch without this line fails that one test from today on.
