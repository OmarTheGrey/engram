---
date: 2026-12-08
author: claude-orchestrator
type: change
card: TW23
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - make test-one T=packages/ingest/test/git.test.ts
  - packages/core/test/unit/ingest.test.ts
  - packages/cli/test/mcp-cli-tools.test.ts
supersedes: none
---

**What.** Card TW23's second review fix pass, on the branch `cells-tw23` (pull request 286). Closed: 1, a commit's closing trailer block is dropped before staging (core's `commitMessageBody`); 2, an earlier count is matched in its own repository only (`stagedCounts` takes the repository); 3, `memory_ingest` takes `git`, `emails`, `reviews`, `logins` and `include_others`, each path checked as `paths` is. Also: git runs without the caller's GIT_ variables and under a time limit, and a bare repository or one git refuses for its owner is said as such.

**Why.** The independent review of the branch.

**Result.** The acceptance file has 17 cases, all passing; each new test failed first. Pilot-run code edited: `packages/core/src/ingest.ts`, which gained pure functions only. Registered bytes: unchanged; no pilot config or registered script reaches that file, as the card's guard checked.

**Consequence.** Ready to merge into `post-dogfood`.
