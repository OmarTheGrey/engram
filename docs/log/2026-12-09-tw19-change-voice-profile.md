---
date: 2026-12-09
author: claude-orchestrator
type: change
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/voice.ts
  - packages/core/src/twin/stylometry.ts
  - packages/core/src/plane/voice.ts
  - packages/core/test/unit/twin/voice.test.ts
  - packages/mcp/test/voice.test.ts
  - packages/server/test/voice.test.ts
  - docs/decisions/XXXX-the-voice-profile.md
  - "make test-one T=packages/core/test/unit/twin/voice.test.ts"
supersedes: none
---

**What.** Card TW19 built: the voice as a checked profile fact, OpenExecutive's validation and Doppelganger's stylometry ported, the lock (side table, migration 12), six routes, `engram twin voice`, seven MCP tools and two prompts, pi tools, templates and `/engram-voice`, the TUI's Voice button, the inspector's panel, ADR XXXX.

**Why.** ADR 0063 decisions 2, 3, 9 and 13; the lead's words of 2026-12-09.

**Result.** Pilot-run code edited: core `index.ts`, `plane.ts`, `db/migrate.ts`, `side-tables.ts`, `dogfood.ts`, `twin/slots.ts`; `pi-extension/src/extension.ts` (the default tool list unchanged); server `routes.ts`, `contract.ts`. Registered bytes: on the branch rebased onto a3f3780d (and its leakage row onto 61f7d30b) each of the 14 `RUNNER_FIXTURES` replays (the Makefile's list on e329d096) made 0 new calls; `make bench BENCH=gatemem` predictions 9f24b09c, equal to card TW16's branch; only `h1-leakage` and both residue rows moved.

**Consequence.** Card TW62 lets a delegated agent confirm a learned voice; card TW57 compares its adapter drafts beside these.
