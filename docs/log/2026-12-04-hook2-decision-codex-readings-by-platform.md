---
date: 2026-12-04
author: claude-agent
type: decision
card: HOOK2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/hook.ts
supersedes: none
---

**What.** Codex's hook reads its shell tool as PowerShell only on Windows.

**Why.** Codex runs commands with PowerShell on Windows and with a POSIX shell elsewhere; reading PowerShell everywhere refused bash commands for PowerShell's glob rules. A caller may pass `readings` to choose.

**Result.** `ls *` passes Codex's hook on Linux and macOS.

**Consequence.** If a Linux user runs Codex under pwsh, PowerShell-only spellings (`gc $env:USERPROFILE\...`) are read as POSIX there; `$env:` and `~` are read in every reading, so the main probes still hold.
