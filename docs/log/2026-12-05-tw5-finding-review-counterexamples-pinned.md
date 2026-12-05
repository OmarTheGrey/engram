---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW5
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - docs/tasks/TW61.md
  - "make test-invariants"
supersedes: none
---

**What.** The independent review of card TW5 found that the delegation invariant failed on main, and card TW61 closed it; both seeds are now pinned.

**Why.** Credit to the review: `ENGRAM_DELEGATION_SEED=987654` failed on SQLite after 88 runs, path 87:4:0:1:8:8:10:14:15:15:17:20:21:24:3:1:18:21:17:17:17:17:11:11:11:11; seed 31337 at run 854.

**Result.** Rerun on main before card TW61 (commit 01f70437) with the file as built, seed 31337 printed path 853:4:4:3:3:7:9:9:10:10:10:8:8:8:8:8:8:8:8, shrunk to the agent's import by a model key, two closes by Dana, the authority actor's acceptance recording the agent's words as `user`; seed 987654 reproduced the review's path exactly. Both are pinned on the frozen first generator (`arbCaseV1`), each asserting the replayed operations, and pass on main since card TW61.

**Consequence.** A generator change no longer moves the pinned cases: the property runs a second generator beside the frozen one.
