---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW9
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/interview.ts
  - packages/server/src/contract.ts
  - packages/core/test/unit/twin/interview-review.test.ts
supersedes: none
---

**What.** Two sessions answering one question: an answer carries `seen`, the earlier answer its session saw, and is refused (outcome `conflict`, nothing written) when that moved; one person's answers are taken one at a time in a process.

**Why.** Review finding 4: both wrote version 2 of the same item, and the first answer was lost.

**Result.** The CLI, the terminal interface, the inspector and pi send `seen` from their state; the CLI's one-shot path takes `--seen <item-id>@<version>|none` and exits 1 on a conflict. A conflict asks the question again on the fresh state.

**Consequence.** The cross-process instant remains (finding and backlog row).
