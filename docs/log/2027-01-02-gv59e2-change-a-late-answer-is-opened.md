---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tui/app.ts
  - packages/cli/src/tui/runner.ts
  - packages/server/src/workspace.ts
  - packages/cli/test/tui/meanwhile.test.ts
supersedes: none
---

**What.** Esc no longer says that a result will be in the log: `log verify` and `doctor` record none. A line says when the command is done, with its exit code, and ctrl+y or the palette opens its answer. A command whose thread died says that it stopped before it answered: that it changed nothing, or that each change is in the log or was not made.

**Why.** The words were true of a write alone.

**Result.** After a stop, a server is silent only of the log it closed itself; a failing store is told of. The help's `ctrl+c` row names ctrl+y too, the one line its goldens and screenshot gain.

**Consequence.** The follow poll's guard and the row of a fact each have a test that fails without them.
