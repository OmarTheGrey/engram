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
  - packages/core/test/unit/no-bypass-hook2.test.ts
supersedes: none
---

**What.** Verification finding M2: `[char[]]` and `-join [char[]]` were no program decoders.

**Why.** A path built from character codes hides its name.

**Result.** `[char[]]` is a string builder and PowerShell computed text; `gc ~/$([string]::new([char[]](...)))/x` is refused. Removing it from both lists fails `M2: [char[]] builds a string`.

**Consequence.** None.
