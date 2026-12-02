---
date: 2026-12-01
author: claude-agent
type: failure
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/commands.test.ts
  - packages/cli/test/registry.test.ts
  - packages/cli/test/tui/keys.test.ts
  - packages/cli/test/parity.test.ts
supersedes: none
---

**What.** The first whole `@engram/cli` run failed 10 tests: the help literal, the registry's env and writes tables, Home's list of commands off Home, the leak-parity list and the 120x40 doctor frames.

**Why.** Each lists every command or names every variable, on purpose.

**Result.** Each was updated for the two commands and the variable; the leak-parity list exempts both with reasons. The rerun passed 1,209.

**Consequence.** Nothing.
