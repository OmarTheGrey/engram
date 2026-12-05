---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW39
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/schema.ts
  - packages/core/src/policy/load.ts
  - docs/tasks/TW20.md
supersedes: none
---

**What.** `purposes.reach` is an optional list of `{purpose, level}`. `level` is `SensitivityLevel`: `public`, `normal`, `private`, `sensitive`, lowest first. The loader refuses a reach purpose that is not in `list`, and a second reach entry for one purpose. The whole block is still refused as not built. The diff keys reach by purpose. The widening rule ranks a purpose with no reach entry above `sensitive`. Decided by the orchestrating session under the lead's delegation of 2026-12-03.

**Why.** TW20's step 5 names a per-purpose highest level. A list keyed by purpose matches the shape of `forbid`. Ranking a missing reach as unbounded keeps the check conservative until TW20 decides what an absent reach means.

**Result.** WeClone was read for ideas only, per ADR 0065, decision 2: the level names, with no code copied.

**Consequence.** If TW20 wants a default reach, it changes the rule and states it in its ADR.
