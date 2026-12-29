---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV70
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/no-bypass-names.test.ts
  - packages/core/src/no-bypass/names.ts
supersedes: none
---

**What.** Which spellings open a file depends on the program, not only on Windows.

**Why.** Some seventy names of one file were tried on a scratch store with PowerShell, cmd, .NET, Python, Node and Git Bash's `cat`.

**Result.** `mem.\a.md` opens in all but Node and Git Bash, which ask for the name as it is; `a.md::$DATA` only in Node and Python; `\??\C:\x` in cmd, .NET, Python and Git Bash, not in PowerShell; `/proc/cygdrive/c/x` only in Git Bash. A name with two dots before a separator opened in none.

**Consequence.** The check runs in Node, so asking the disk could not have shown the first: Node says that `mem.` is not there. Names are worked out by text, and refused whichever program is named, since the check does not know what a program will ask for.
