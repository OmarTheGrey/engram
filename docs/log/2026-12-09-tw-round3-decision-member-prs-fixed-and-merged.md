---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW-ROUND3
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/log/2026-12-09-tw34-change-fix-pass.md
  - docs/log/2026-12-09-tw24-change-review-fixes.md
  - docs/log/2026-12-09-tw22-change-review-fix-pass.md
  - docs/log/2026-12-09-tw47-change-review-fix-pass.md
  - docs/log/2026-12-09-tw42-change-review-fix-pass.md
supersedes: none
---

**What.** The team member's pull requests #298 (TW34), #299 (TW47), #300 (TW22), #301 (TW42) and #302 (TW24) were retargeted from main to `post-dogfood`, each reviewed independently, fixed on his own branch after `post-dogfood` was merged into it with a normal merge commit (never a rebase or force push), and squash-merged.

**Why.** The lead's words of 2026-12-09: "Review the open PRs and fix then merge them as well". Fixing on his branches keeps his commits and pull requests as the record.

**Result.** Every review asked for fixes; blocking findings included TW24's batches over 500, TW34's `act` hidden from every MCP session, TW22's parser crashes and third-party ids in `provenance.ref`, and TW42's rule missing from the dogfood list. Fix heads `1f29aa76`, `e80017c9`, `4fcb4a8b`, `f2cb4ed0`, `209888c5`; each branch was checked merged with the current `post-dogfood` before its squash.

**Consequence.** The member should pull his branches before working on them again.
