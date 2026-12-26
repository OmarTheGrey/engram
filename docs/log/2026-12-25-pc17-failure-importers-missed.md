---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: PC17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/bench/test/ablation-unreachable.test.ts
supersedes: none
---

**What.** The unreachability test missed four ways a source could load an ablation: a renamed `createRequire`, the script's path given to a child process, a deep path into core's package, and an import between two strings that hold comment marks (independent review).

**Why.** It found imports and removed comments by regular expressions.

**Result.** Each source is parsed, by the parser vitest exposes, and every string that names a file of the repository is followed, whatever the call around it. The four are planted as tests, with a comment as the control. The product's sources still reach nothing.

**Consequence.** Not covered: a path put together from pieces at run time. No source holds the folder's, the script's or the build's name for one. A path inside a sentence counts only when it names an ablation, since one message in the server names a test file.
