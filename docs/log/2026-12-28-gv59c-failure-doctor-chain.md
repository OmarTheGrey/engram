---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/doctor-cost.test.ts
  - packages/adapters/src/letta/index.ts
  - packages/adapters/test/letta/fresh.test.ts
supersedes: none
---

**What.** `engram doctor` does not reach half a second, after its Letta probe went from sixteen git processes to eight.

**Why.** The review showed that a repository doctor has just made for itself need not be asked what is known of it.

**Result.** Six of the eight must follow one another: make the repository, stage, commit, list the history, read it, and commit the delete. Each is a process of about 50 ms, and each proves something the probe claims. The repository's content is held to be the same as an ordinary one's.

**Consequence.** Half a second is out of reach while the probe runs git. An item's history now takes two git calls in any repository, not three.
