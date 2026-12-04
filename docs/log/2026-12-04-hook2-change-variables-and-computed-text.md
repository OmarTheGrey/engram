---
date: 2026-12-04
author: claude-agent
type: change
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass/computed.ts
  - packages/core/src/no-bypass.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
  - ENGRAM_OFFLINE=1 pnpm exec vitest run packages/core/test/unit/no-bypass-hook2.test.ts packages/core/test/property/no-bypass-reach.test.ts packages/mcp/test/hook2.test.ts
supersedes: none
---

**What.** Core's shell check reads variables with the values it knows (the home folder under every shell's spelling, the folders derived from it, `PWD`, a caller's `BypassCheck.vars`, and values the command assigns), judges words floating where the command assembles text at run time, and refuses what it cannot judge while anything is guarded.

**Why.** Card E8.20's review found `cat $HOME/.engram-keys/x`, `gc $env:USERPROFILE\.engram-keys\x` and `cat $(echo ...)` reaching a key folder an agent's MCP tools now write.

**Result.** The unit file's variable and computed-text sections pass: 30 variable probes and 47 computed-text probes denied, 12 and 18 benign commands allowed (`packages/core/test/unit/no-bypass-hook2.test.ts`, 208 tests in all). Removing the expansion fails 47 of 210 tests across the unit and property files.

**Consequence.** The pi extension and both hooks gain the rules with no code of their own.
