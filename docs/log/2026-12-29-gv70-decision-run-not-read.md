---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV70
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass/programs.ts
  - packages/cli/test/entries.test.ts
supersedes: none
---

**What.** From inside packages/cli, a program of the CLI is refused when a command runs it, not when a command names it; and the folder is known by its package.json.

**Why.** The routes from outside refuse any mention, at a cost ADR 0014 states. From inside, that rule would refuse `git diff src/main.ts`, and every other project with a `src/main.ts`.

**Result.** A word counts as run when a runtime, a shell or a loading option that stands as a command is given it, or by its own path. The programs entries.test.ts finds are refused in some thirty ways, for both harnesses and both shell tools; as many commands that read, edit or check one pass, as does another package's file of the same name.

**Consequence.** One small file is read when a command runs a program's name. A runtime not on the list is not seen.
