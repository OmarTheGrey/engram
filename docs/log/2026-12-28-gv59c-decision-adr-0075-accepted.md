---
date: 2026-12-28
author: claude-orchestrator
type: decision
card: GV59
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0075-the-built-form-and-the-hooks-short-path.md
  - packages/cli/test/hook-damage.test.ts
supersedes: none
---

**What.** ADR 0075 is accepted: the CLI has a built form beside its source, and the hook lets a call go on in one process when the check itself finds nothing.

**Why.** Loading was nearly the whole time of every start, and a hook runs before each tool call of an agent.

**Result.** One review found four blocking faults around the check and none in it. Each is fixed and held by tests, and three sentences of the record that claimed more than the code did now say what it does.

**Consequence.** Every start looks at its files, a stale or damaged build is followed by the source, and a hook's silence is an answer only when the program says so.
