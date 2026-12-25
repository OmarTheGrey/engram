---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV53
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - scripts/test/invariants-target.test.ts
  - docs/tasks/GV53.md
supersedes: none
---

**What.** The card's first attempt was interrupted after committing its failing test and leaving most fixes uncommitted, with no resume notes, card file or PR plan. The second attempt rebuilt the state from the diff and from the data reruns' outputs in the worktree, which it compared again with the MANIFEST before relying on them.

**Why.** The resume file the round's addendum asks for had not yet been written.

**Result.** Nothing was lost; every reused change was reread and its tests rerun.

**Consequence.** The resume file is written first in the attempt, before any change. A second interruption, during `make test-invariants` after the commit, cost only gates: the third attempt reread the diff and ran every gate again. A third, at the usage limit with the third attempt's edits uncommitted, was picked up by the fourth, which committed them before any gate.
