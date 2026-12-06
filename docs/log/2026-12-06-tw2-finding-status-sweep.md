---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW2
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - docs/tasks/E8.18.md
  - docs/tasks/twin-delegable.md
  - "git log origin/main --format='%h|%cs|%s'"
supersedes: none
---

**What.** A script set every card file under `docs/tasks/` whose work is merged on main to "Status: done, merged in #N (`hash`, date)", each number and hash read from `git log origin/main`.

**Why.** The review of card TW2 found 49 more merged cards still saying "awaiting review".

**Result.** Of 244 files with a Status line: 24 set earlier by this card; 123 converted by the script from two older forms; 12 by hand (E8.15, E8.19, E8.20, E9.3, E9.17, FLAKE, HOOK2, L3, PC1, TUI-W, X1, and TW44's order); RN1's PR 6 clause too. Unchanged: 16 skipped (TW2, TW8, TW11, TW12, TW13 and eleven handed over), 62 not merged or partly open, 7 with no pull request (step 0's E0.1, E0.2, E0.3, E0.5, A3, and two plans). Four dates moved a day (E2.6, RD1, RV1, RV2): their squash commits fall after local midnight.

**Consequence.** None.
