---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: PC17
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/configs/ablations.json
  - packages/core/test/ablation/ablations.test.ts
supersedes: none
---

**What.** The latency half's cells run on SQLite alone, in one process. E9 names both backends for T7 and neither for T11.

**Why.** Each backend takes about fifteen hours on a quiet machine, and T7 already times the full guard on both. SQLite is the default log and the one the service level is first read on.

**Result.** The config's `backends`, the result, the register and the claim say so. The arms' answers are held equal on SQLite and the embedded Postgres by the unit tests.

**Consequence.** One process on SQLite has no other writer to wait for, so what the read snapshot buys under contention is likely understated; the table must not be read as Postgres's. Adding `postgres` to the config measures it, for a later card.
