---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV6
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/durability.ts
  - research/configs/durability.json
  - packages/cli/src/doctor.ts
supersedes: none
---

**What.** One flag names the mode for both backends: `--durability full|normal`. Full, the default, sets nothing (SQLite FULL is node:sqlite's build default, read back as `synchronous=2`; Postgres `synchronous_commit` on is the server's), so every surface opens as before; normal sets SQLite `synchronous = NORMAL` on the writing connection and sends `synchronous_commit=off` at startup. What a committed decision survives is a stated table (an application crash yes in both; a power loss only under full), held equal between core's SURVIVES and the research config by a test. `engram doctor` reads the mode back from a connection, never from the flag.

**Why.** The plan's rule 5 and finding F4: a durability left unstated cannot be checked. The lead's words of 2026-12-13 (close the open questions).

**Result.** Doctor states full by default and warns under normal.

**Consequence.** Normal is never a default; the latency table names each figure's mode.
