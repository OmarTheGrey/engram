---
date: 2026-12-04
author: claude-agent
type: finding
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/hook.ts
  - packages/mcp/test/hook2.test.ts
  - packages/mcp/test/codex-hook.test.ts
supersedes: none
---

**What.** Codex's hook read its shell tool as PowerShell on every platform, so under the dot rule `ls *` stayed refused for Codex on Linux in any project holding `.codex/`.

**Why.** Codex runs its shell tool with PowerShell on Windows only.

**Result.** `HookScope.readings` defaults to POSIX, plus PowerShell on Windows (`codexReadings`); codex-hook.test.ts passes both readings explicitly so its PowerShell cases run everywhere.

**Consequence.** On Windows Codex still refuses `ls *` under PowerShell's reading (backlog).
