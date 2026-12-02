---
date: 2026-12-02
author: claude-agent
type: failure
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/flows.test.ts
  - packages/cli/src/tui/screens/grants.ts
supersedes: none
---

**What.** The first words for a grant's removal, with the typed field's two lines, cut the command line out of the undo dialog at 80x24, and the flow test that checks the `--remove` argument failed.

**Why.** The undo appends its own sentence, and the typed field takes room the command line had.

**Result.** The removal says one sentence, the item id left to the command line; the undo's sentence is shorter. The dialog shows the whole command at 80x24 again.

**Consequence.** Own words for a typed confirmation must fit 80x24 with the command.
