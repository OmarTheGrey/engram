---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/bench/guard-surfaces.ts
  - packages/core/test/bench/guard-surfaces.test.ts
supersedes: none
---

**What.** Review finding B3: card GV23's surfaces bench sends 51 guards as one actor to `engram serve`, whose new defaults refused 29 of them with status 200. The bench took each for a warm guard, so a quiet run would have committed refusals as times.

**Why.** Admission control is on by default on every served guard, and I had looked for registered runs that take it, not for benches that spawn the command.

**Result.** A run of 31 guards failed first (8 refused, no error recorded). The bench now starts the server with `--guard-admission off`, and an answer that decided nothing is an error on every surface, which bars a result.

**Consequence.** No committed figure moved: the bench has no committed result.
