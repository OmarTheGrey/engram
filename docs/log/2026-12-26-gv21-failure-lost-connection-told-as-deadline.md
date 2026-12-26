---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/ai-sdk/src/index.ts
  - packages/pi-extension/src/extension.ts
  - packages/kit/src/index.ts
  - packages/cli/test/lease.test.ts
supersedes: none
---

**What.** After the rebase over card GV35, two surfaces that card added told a lost connection to the log's database as a missed deadline: the AI SDK's recall tool, whose line a model reads, and pi's notice, which also said that nothing was recorded. Nothing conflicted, so the merge alone kept both wrong.

**Why.** Each worded every guard without a decision and without a refusal as a deadline, which was true until this card's rule `engram/guard/connection-lost`.

**Result.** Both name the lost connection, and the kit's undecided recall gives its reason. Neither says nothing was recorded, since a commit in flight may have been. The two tests failed first. Another holds that a second server under another policy is refused before card GV32b's policy event is written; that one passed at once.

**Consequence.** Whoever adds a rule to an undecided guard looks for every surface that words one.
