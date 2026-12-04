---
date: 2026-12-04
author: claude-agent
type: change
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/no-bypass-hook2.test.ts
  - packages/core/test/property/no-bypass-reach.test.ts
  - packages/mcp/test/hook2.test.ts
  - ENGRAM_OFFLINE=1 pnpm exec vitest run packages/core/test/unit/no-bypass-hook2.test.ts packages/core/test/property/no-bypass-reach.test.ts packages/mcp/test/hook2.test.ts
supersedes: none
---

**What.** Three test files: the rules against the hook's own two checks in core, a property over generated spellings and quoting styles, and both harnesses' hooks on the review's probes.

**Why.** The testing convention asks for the acceptance test first and a property where the input space is large; the hooks must be shown to reach core's rules unchanged.

**Result.** 208 unit tests, 2 properties at 200 runs each (2,000 each also pass, 108 s) and 4 hook tests pass. Mutation: dropping variable expansion fails the property with `posix: cat $HOME/.*/operator.pem`.

**Consequence.** The acceptance command of `docs/tasks/HOOK2.md` is these three files.
