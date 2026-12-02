---
date: 2026-12-02
author: claude-agent
type: change
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/tui/reach.test.ts
supersedes: none
---

**What.** The reach test skips a path only when it is one of card OKP's two commands (named in a `PENDING` set) and the registry lacks it; every other path must name a registry command.

**Why.** Review finding TUI-W-5: the skip covered any path whose command was absent, so a misspelt or renamed key would skip silently.

**Result.** With `hook install` misspelt in the paths, two tests fail (the coverage test and the path's own) where it used to skip. 21 pass and OKP's 2 skip as before.

**Consequence.** After card OKP merges, `PENDING` can be emptied (card step 7).
