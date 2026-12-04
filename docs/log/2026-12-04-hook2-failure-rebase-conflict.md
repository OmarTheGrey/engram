---
date: 2026-12-04
author: claude-agent
type: failure
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/backlog.md
supersedes: none
---

**What.** Rebasing on origin/main ec922f88 stopped on `docs/tasks/backlog.md`.

**Why.** Card E8.20 (#237) and HOOK2 each appended a section after the same rows.

**Result.** Both sides kept, E8.20's rows first; no row lost or duplicated; the rebase finished.

**Consequence.** E8.20's shell-gap row is now marked fixed by HOOK2.
