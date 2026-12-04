---
date: 2026-12-04
author: claude-agent
type: decision
card: HOOK2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass.ts
  - docs/decisions/0014-no-bypass.md
supersedes: none
---

**What.** A whole-tree walk over a folder holding a protected path is a hit unless the folder lies inside one of the check's `ancestorsBelow` folders that does not hold the home folder: the project for the hooks, the session's cwd for pi.

**Why.** Walking the project is the daily `grep -rn TODO .`; walking the home folder or above reaches the log and the key folders. Using the cwd instead would let a session started in the home folder walk it, and would refuse walks from a project subfolder's parent less predictably.

**Result.** `grep -rn TODO .` and `find . -name '*.ts'` pass; `grep -r PRIVATE ~` and `grep -rn x ..` from the project are refused.

**Consequence.** If wrong, a walk over a project that holds its own log or keys is missed (backlog row "Secrets inside the project").
