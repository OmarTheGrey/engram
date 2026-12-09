---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW10
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tui/forms.ts
  - packages/cli/test/tui/twin.test.ts
supersedes: none
---

**What.** The terminal's profile screen drew card TW7's "Judge validity windows at" field and never sent it: the form writes `--at` only for a read, why not and the test clock (`offersAt` in `forms.ts`), so the profile was always read as of now.

**Why.** `offersAt` predates the twin commands.

**Result.** The fix pass adds `twin profile` to it, which the fourth finding's test needs. `twin ask` has the same field and the same gap; it is card TW13's and left as it is.

**Consequence.** Card TW13's owner may add `twin ask` the same way.
