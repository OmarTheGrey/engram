---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/doctor.ts
  - packages/server/src/workspace.ts
  - packages/cli/test/doctor-work.test.ts
  - packages/cli/test/doctor-cost.test.ts
supersedes: none
---

**What.** `engram doctor` begins every check that waits (git, Mem0, the store's folder, a model's hash, an upstream) beside the others and says each line as its check ends. It opens the log once for all its questions. A check that fails says what to do next, in text and as `next` in `--json`.

**Why.** It asked one thing after another, and opened a log twice a check, which on Postgres was twelve connections.

**Result.** One Postgres connection; a server that does not answer is waited for once, after this machine's own checks. The adoption notes are counted by an index, in one pass. Git's calls stand four deep, not six, and git starts no `maintenance` of its own there. Every check is still made; `--json` keeps its order.

**Consequence.** A store of ten thousand files is now most of doctor's time: each is opened, as the check requires.
