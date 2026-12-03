---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.6
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - .github/PULL_REQUEST_TEMPLATE.md
supersedes: none
---

**What.** The merge of main into the branch committed the uncommitted `PR.md` with the conflict resolution (`git add -A`).

**Why.** The register files conflicted, and every changed path was staged at once, the untracked description among them.

**Result.** Commit f66196a8 removes it from the index; the branch's diff against main holds no `PR.md`. Also on the way: the gate mutation audit refused two runs, once for an uncommitted comment and once because `PR.md` was written while it ran; the third, with the tree untouched, reproduced its bytes.

**Consequence.** Stage a merge's resolved files by name.
