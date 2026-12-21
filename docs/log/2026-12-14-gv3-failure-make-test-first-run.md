---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/test/unit/log/attestations.test.ts
supersedes: none
---

**What.** The first `make test` failed 32 tests in 17 files. Two files were this card's: `consent-counts.test.ts` pins statements per call, which the projection's head, counts and read counts move; and an attestations test migrated a log only to 10 and appended, where an append now needs migration 14's tables. The other 15 files timed out under load from other agents (letta conformance, runner b3, b6, count and lint tests, server leakage, CLI parity, setup and reach, MCP supersede, guard harness on Postgres, cedar, secrets admission); each passed run alone.

**Why.** Statement counts were pinned beside main's; the attestations test assumed migration order up to 11.

**Result.** The counts carry a `now` column with the card's reason; the attestations test migrates all but 11, then 11.

**Consequence.** None for decisions: no assertion on a decision failed.
