---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW10
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - docs/design/screens/doctor.ansi
  - packages/cli/scripts/tui-screens.ts
supersedes: none
---

**What.** `make tui-screens` rewrites `doctor.ansi`, `.html` and `.png` on every machine and worktree: its local model line prints the checkout's absolute path, and its digest key line a fresh key id.

**Why.** The doctor shot does not shorten the repository path the way it shortens the workspace folder, and the digest key is drawn new each run.

**Result.** This card kept the committed doctor files and committed only the profile and twin shots and the index.

**Consequence.** Belongs to the cards that own the screenshots and doctor's local model check; not fixed here.
