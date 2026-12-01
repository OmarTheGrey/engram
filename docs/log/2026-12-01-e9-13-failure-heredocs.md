---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.13
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/log/2026-12-01-e9-13-change-write-path.md
supersedes: none
---

**What.** Several shell heredocs carrying Python edits failed with an unmatched quote.

**Why.** The Bash tool breaks on backticks and some quotes in heredocs, as the brief warned.

**Result.** Each edit was redone from a Python file written with the Write tool; nothing was half-applied.

**Consequence.** Edits go through files, not heredocs.
