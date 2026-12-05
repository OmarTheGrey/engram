---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW9
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/twin.ts
  - packages/cli/test/twin-interview-review.test.ts
supersedes: none
---

**What.** In the terminal, `/quit`, `/back` and `/skip` are commands on any line, and nothing of a list is saved until an empty line finishes it.

**Why.** Review finding 3: a command typed partway through a list was saved as an entry, and the end of the input saved a half-typed list.

**Result.** On `/quit`, ctrl+c, the end of the input, `/back` or `/skip` partway through a list, its lines are dropped and the person is told how many and why. The honest choice: a list the person did not finish is not what they meant to say.

**Consequence.** A person who wants a list saved ends it with an empty line, as the prompt says.
