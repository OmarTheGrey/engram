---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV70
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass/commands.ts
  - packages/core/test/unit/no-bypass-ordinary.test.ts
  - packages/cli/test/entries.test.ts
supersedes: none
---

**What.** The first form refused ordinary commands that nothing had refused: `rg -F "..." src`, `mount | grep ' / '`, a commit message or a here-document that says `mount . again`, `echo {}.` under xargs, and in packages/cli `grep -n start src/main.ts`.

**Why.** Three causes. A name of dots alone was trimmed to nothing, which is the current folder. A command's name was looked for wherever the word stood. And the card's list of ordinary commands was its author's own.

**Result.** A text is cut into commands as a shell cuts it, and a name counts only where a command stands. The review's 495 commands in three folders and this repository's 1,311 are refused exactly as before the card.

**Consequence.** The review's cases are in the tests. The entry that said none was refused anew was true only of the commands it had asked.
