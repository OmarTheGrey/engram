---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---
**What.** The review planted three leaks the first list let through in both modes: a count of every item in a write's `event.reason`, the guard's `filtered` set to it, and the count appended to a plan.

**Why.** The kept entries for `write` held for every write, `guard filtered` was kept outright, and `actsPlan plan` was kept whole.

**Result.** The write entries apply only to a write under a held id or into a scope the asker may not read (`when`); `guard filtered` differs once an ended grant is generated, so it is declared and removed under the option; `plan` allows only `(set|declared) at seq N` to differ. The three plants are permanent tests, each caught. An entry no pair exercises must say so; the test prints the count.

**Consequence.** An ordinary allowed write is compared byte for byte.
