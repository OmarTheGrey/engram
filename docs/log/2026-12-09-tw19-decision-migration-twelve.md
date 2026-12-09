---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
  - packages/core/src/plane/voice-lock-table.ts
supersedes: none
---

**What.** The voice lock's migration is id 12, not 11: the coordinator's word of 2026-12-09 that pull request #298 (card TW34) takes 11 and merges into post-dogfood first. The id, the comments, the ADR, AGENTS.md and the log entries say 12; the failure entry is renamed `migration-twelve-tests`.

**Why.** Migrations apply in id order and each id is held once; two cards cannot both take 11.

**Result.** Until #298 merges, the branch's ids run 1 to 10 and 12; `migrate` applies by id and no test pins the ids as contiguous. The erasure residue run made with id 11 was stopped and its files put back, to be rerun on the rebased branch.

**Consequence.** At the final rebase the next free id is checked again on origin/post-dogfood.
