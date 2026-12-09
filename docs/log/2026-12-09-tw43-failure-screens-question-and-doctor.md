---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW43
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/scripts/tui-screens.ts
  - docs/design/screens/index.md
supersedes: none
---

**What.** The first `make tui-screens` stopped: the question "deploy rota checklist" returned only Sam's note, not his team note "Sam owns the deploy checklist." It then rewrote `doctor.ansi`, `.html` and `.png` with this worktree's path and a new random digest key id.

**Why.** The read did not return an item matching two of the question's three words; the doctor frame names the machine's folders and the run's key.

**Result.** The question is "deploy", which both items match. The doctor files were restored from the base.

**Consequence.** Regenerating the screens moves the doctor frame on every machine; it is kept out of a commit unless doctor changed.
