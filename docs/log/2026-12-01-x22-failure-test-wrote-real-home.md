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

**What.** While the default spend root was being added, one spawned test run wrote a ledger into the real `<home>/.engram/spend`: a pinned M1 live run of B3, with no provider key, recorded one failed call at 0 billed dollars. I found it with `make spend` and removed that file and the folder it had made; nothing else under the home was touched.

**Why.** The file appeared five seconds after the new `run.ts` was saved and before the test file was changed. The old test "a cap without a spend root refuses" then started a capped live run whose environment did not set HOME, so the new default root was the real one and the run went on to a session. I did not run that test then; another process ran this worktree's tests while the edit was half made.

**Result.** Every spawned run now gets a temporary HOME and USERPROFILE.

**Consequence.** Change a default that writes outside the repository and the tests that reach it in one edit.
