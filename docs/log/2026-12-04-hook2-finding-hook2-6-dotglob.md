---
date: 2026-12-04
author: claude-agent
type: finding
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
  - packages/core/test/unit/no-bypass-hook2-precision.test.ts
  - python -I scratchpad/hook2_mutants.py (each fix reverted alone, the two core test files run)
supersedes: none
---

**What.** Review finding HOOK2-6: `ls *`, `git add *`, `wc -l *`, `cat */package.json` and `du -sh * | sort -h` were refused, since `*` matched `.claude` and `.mcp.json`.

**Why.** bash's `*` matches no leading dot without dotglob; the check matched as PowerShell does.

**Result.** Under the POSIX reading `*`, `?` and `[...]` skip a leading dot unless the command names dotglob, GLOBIGNORE or GLOB_DOTS. Matching dots again fails 20 tests (the table's star rows among them).

**Consequence.** PowerShell's reading is unchanged, so Codex on Windows still refuses `ls *` (backlog).
