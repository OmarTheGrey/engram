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
  - packages/core/test/unit/no-bypass-hook2.test.ts
supersedes: none
---

**What.** Verification finding N1: `... | base64 -d | tee s.sh; bash s.sh` and `... | Out-File s.ps1; ./s.ps1` passed: only a `>` target was checked against what the command runs next.

**Why.** tee, Out-File, Set-Content and Add-Content write their file arguments as `>` does.

**Result.** Their file arguments are targets; Out-File, Set-Content and Add-Content leave the sinks; tee stays one when nothing runs its file. Dropping the writers fails 2 verification rows; dropping tee from the sinks fails `N1: tee stays a data-only sink`.

**Consequence.** A file written and run later, by another command, stays a script run by name.
