---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/noninterference-kit.ts
  - packages/server/test/noninterference.test.ts
  - docs/decisions/0047-by-id-read-and-scope-list.md
supersedes: none
---

**What.** Card GV31's property as built: for an asker A and two logs that agree on what A may read, every route, called by A with the same bodies in the same order, answers alike outside the declared list. L2 adds others' acts placed before random calls of A's; A's call i runs at its own clock tick and draws ids from its own sequence; both logs keep the chain under one seed, so the log id is one server's. It is the fourteenth property of `make test-invariants`, since the plan reserves the twelfth and thirteenth for cards GV10 and GV7.

**Why.** The lead's words of 2026-12-13, "cover all possible angles in the overhaul"; ADR 0073, decision 3. Keying ids and time by A's call keeps a hidden act from shifting every later answer.

**Result.** Report mode, the option and a planted leak, on SQLite and embedded Postgres.

**Consequence.** Card GV9's level and category pairs are one more `HiddenOp` kind.
