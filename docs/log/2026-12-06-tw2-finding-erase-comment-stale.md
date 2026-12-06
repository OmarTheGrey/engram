---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW2
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
  - packages/server/src/routes.ts
supersedes: none
---

**What.** A code comment in `packages/cli/src/erase.ts` (line 9) still says `engram erase` runs "never --server: an offboarding has no route yet".

**Why.** Found while narrowing the backlog row "Offboarding on the served surfaces".

**Result.** `POST /erase` exists since card E8.20 (#237), and `engram erase` and the route share one sequence (`eraseWorkspace`, `packages/server/src/erase.ts`). The command's help still says "on this machine only; never --server", which holds by choice; only the comment's reason is stale. Card TW2 is documents only, so the comment is not changed; it is added to the code-comments bullet of "Stale wording" in `docs/decisions/consistency.md`, which the backlog row "Stale wording in the ADRs and the architecture" holds for a sweep.

**Consequence.** The next documentation sweep, or card TW28, fixes the comment.
