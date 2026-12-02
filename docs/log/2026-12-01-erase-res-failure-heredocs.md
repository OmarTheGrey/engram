---
date: 2026-12-01
author: claude-agent
type: failure
card: ERASE-RES
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/log/2026-12-01-erase-res-change-adoption-purge.md
supersedes: none
---

**What.** Three edit scripts passed through a Bash heredoc broke: two on quotes, one writing a literal newline into a TypeScript string.

**Why.** The brief warns heredocs with quotes or backticks break on this machine.

**Result.** Rewritten as files through the Write tool and run with `python -I`; the broken string was fixed before any test ran on it.

**Consequence.** Edit scripts go through files.
