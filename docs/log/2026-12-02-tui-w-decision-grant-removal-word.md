---
date: 2026-12-02
author: claude-agent
type: decision
card: TUI-W
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/asks.ts
  - packages/cli/test/tui/asks-destructive.test.ts
supersedes: none
---

**What.** A `grants` call with `--remove` asks "Remove a grant?" and takes as the word to type the holder of each removed grant (the part of the `--remove` value before its first comma), distinct holders joined by a comma; an undo that removes a grant asks the same way.

**Why.** The card asks for the word from the named field. A whole grant (`person:sam,class=semantic,mode=read,expires=...`) is too long to type, and the holder is what a person checks before cutting access. Undo is not exempt: the screen cannot know whether anyone came to rely on the grant since.

**Result.** The undo is one more step: the holder typed, then enter.

**Consequence.** A grant change that only adds keeps the dialog of a change of state, with nothing typed.
