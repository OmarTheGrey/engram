---
date: 2026-12-01
author: claude-agent
type: failure
card: X22
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/spend-cap.test.ts
  - packages/runner/scripts/run.ts
supersedes: none
---

**What.** While the default spend root was being added, a spawned test run wrote a ledger into the real `<home>/.engram/spend`: a pinned M1 live run of B3, with no provider key, recorded one failed call at 0 billed dollars. `make spend` showed it; I removed that file and the folder it made, and touched nothing else under the home.

**Why.** It appeared five seconds after the new `run.ts` was saved, before the tests were changed: the old test "a cap without a spend root refuses" started a capped live run with no HOME override, so the default root was the real one. Another process ran this worktree's tests mid-edit; I had not run them then.

**Result.** Every spawned run now gets a temporary HOME and USERPROFILE.

**Consequence.** A default that writes outside the repository changes in one edit with the tests that reach it.
