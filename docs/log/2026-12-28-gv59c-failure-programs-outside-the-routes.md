---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass/shell.ts
  - packages/cli/test/entries.test.ts
supersedes: none
---

**What.** Two new programs of the CLI could be run by an agent's shell where the old one was refused.

**Why.** The check knew the CLI by its folder and by the name of its first file, and the card gave it a second file and a built one.

**Result.** The routes now name each program and the built form's folder. A test finds every file that is a program, by what it holds, and fails for one with no route.

**Consequence.** The next new program cannot be forgotten.
