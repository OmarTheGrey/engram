---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
supersedes: none
---

**What.** A scripted text replacement in the worktree replaced every `/` in `packages/server/src/disclosure.ts` with `*`, uncommitted.

**Why.** The helper took a list of pairs; given a single pair, PowerShell flattened the list, so the helper read the two strings as pairs of characters and replaced the first character of each with its second.

**Result.** Noticed at once, before any test ran on it: the file was restored from the last commit with `git checkout` and the edits made again one by one with the editor, then checked by a full run. Nothing was committed from the damaged file.

**Consequence.** Single replacements are made with the editor, never the helper; a helper's single pair is written `@(,@(old, new))`.
