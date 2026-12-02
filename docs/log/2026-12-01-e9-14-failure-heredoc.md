---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.14
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
supersedes: none
---

**What.** A Python edit of the registry passed through a Bash heredoc broke on the quotes in its strings.

**Why.** The brief warns of this.

**Result.** Bash reported an unexpected end of file and nothing was written; the edit ran from a script file instead.

**Consequence.** Script files for multi-line edits.
