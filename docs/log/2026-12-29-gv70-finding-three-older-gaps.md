---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV70
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0014-no-bypass.md
  - packages/core/src/no-bypass.ts
supersedes: none
---

**What.** The review of this card found three spellings that pass now and passed before it: `pushd src && ls && popd && cat mem/a.md`, PowerShell's `gc README.md,mem\a.md`, and `docker run -v ~/.engram-keys:/k`.

**Why.** After a leading `cd dir &&` the check judges the rest in that folder alone, and does not know that `popd` or `cd -` leaves it. A list with commas is one word to it. A container's mount is the program's own argument, with a colon the check splits only once.

**Result.** Not fixed here. None is a trick: the first two are ordinary ways to write a command.

**Consequence.** They are card GV74's, and ADR 0014 names them as open.
