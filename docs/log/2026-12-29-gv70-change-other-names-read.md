---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV70
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass/names.ts
  - packages/core/src/no-bypass/operators.ts
  - packages/core/src/no-bypass/programs.ts
  - docs/decisions/0014-no-bypass.md
supersedes: none
---

**What.** The no-bypass check reads Windows' other names of a file, drives and shares a command names for itself, values worked on before use, `~+` and `~-`, and the CLI run by a bare file name from its own folder.

**Why.** Card GV59c's review found that every form of the hook let them through.

**Result.** Each kind is read by a rule and not by samples: a path is judged by the plain path it is a name of; an operator gives what the shell gives, against bash's and cmd's own answers; a program is known by its folder's package.json. The short path, the full hook, both harnesses and pi ask the one check. The new tests are `no-bypass-names`, `no-bypass-operators` and `no-bypass-ordinary` in `packages/core/test/unit`.

**Consequence.** ADR 0014 is amended with what is read and what stays out of reach.
