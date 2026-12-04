---
date: 2026-12-04
author: claude-agent
type: finding
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass/computed.ts
  - packages/core/test/unit/no-bypass-hook2-verify.test.ts
supersedes: none
---

**What.** Verification finding N2, the most serious: decoded or parsed text reached a path through PowerShell, `... | ConvertFrom-Json | Set-Content -Value '{}'` (which could rewrite `~/.claude/settings.json`), `Select-String -Path $p`, `Import-Csv $p`, `Get-FileHash $p`, `Get-Item` after `[IO.Path]::Combine`.

**Why.** PowerShell binds a path by property name and takes it from any variable; the first draft knew a few cmdlets only.

**Result.** Once computed text stands in a stage or an assignment, every later cmdlet, alias, call operator or .NET file call is refused unless it is on an allowlist of data sinks (ADR 0014). Removing the rule fails 6 verification rows.

**Consequence.** A pipeline that computes text and then formats or sorts it passes.
