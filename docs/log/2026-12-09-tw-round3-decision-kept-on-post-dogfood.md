---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW-ROUND3
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - "git log --oneline 384d9b34..89bfaa2f"
  - docs/log/2026-12-08-tw-round2-decision-post-dogfood-branch.md
supersedes: none
---

**What.** Round 3 was built and merged on `post-dogfood`, as round 2 was. A branch `twin-round-3`, made and pushed for a few minutes with no commits, was deleted unused.

**Why.** The lead asked "Now in a new branch, do round 2 of the twin cards and drive it to completion". Round 2 had already merged, so the orchestrating session read it as the next round (TW17, TW43 and TW19, then TW18; TW20 held) and made a new branch. The lead then said "Keep it in post dogfood".

**Result.** Every pull request of the round targets `post-dogfood`; the team member's five were retargeted to it from main.

**Consequence.** `post-dogfood` still merges into main by fast-forward or a merge commit, never by squash, since its MANIFEST cells name its commits.
