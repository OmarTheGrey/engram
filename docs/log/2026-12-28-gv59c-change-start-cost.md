---
date: 2026-12-28
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/built.test.ts
  - packages/cli/src/choices.ts
  - packages/server/src/otlp.ts
  - docs/decisions/0075-the-built-form-and-the-hooks-short-path.md
supersedes: none
---

**What.** Part c of the speed card: a command, a server and the hook start from a built form, and load only what they use.

**Why.** Loading some 1,200 source files was nearly the whole time of a command.

**Result.** The help loads 11 source files in place of 1,198, the hook 19 in place of 1,658, and a call to the plane 866. Built, they load 15, 15 and 22. A blocked call starts two processes in place of three. The counts are held by tests with a planted regression each.

**Consequence.** Existing hook and server entries start the same launcher. `pnpm install` builds, and a changed source runs from source until it is built again.
