---
date: 2026-12-02
author: claude-agent
type: change
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/asks.ts
  - packages/cli/src/tui/app.ts
  - packages/cli/test/tui/asks-destructive.test.ts
  - packages/cli/test/tui/__frames__/confirm-remove-80x24-default.txt
supersedes: none
---

**What.** Each destructive command asks in its own words, with its typed word from the named field: key revoke's id from its positional, a grant's removal from `--remove`, erase's person from `--person` (card E9.14, verified). Review approve and reject say their own words; a written file is named from `--out` by name, with what it holds.

**Why.** Key revoke took `argv[2]`, which is `--keys` when the flag comes first, as erase did before E9.14's review. Review reject said the retention sweep's words. Audit export's file was called "the bundle".

**Result.** `asks-destructive.test.ts`, 6 tests; mutant `argv[2]` restored for key revoke fails it. New frames `confirm-remove` at both sizes and four themes.

**Consequence.** The queue screen no longer appends its own words: the palette's forms and line mode ask in the same ones.
