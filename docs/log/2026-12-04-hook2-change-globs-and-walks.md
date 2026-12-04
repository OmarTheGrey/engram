---
date: 2026-12-04
author: claude-agent
type: change
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass.ts
  - packages/core/src/no-bypass/paths.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
  - ENGRAM_OFFLINE=1 pnpm exec vitest run packages/core/test/unit/no-bypass-hook2.test.ts packages/core/test/property/no-bypass-reach.test.ts packages/mcp/test/hook2.test.ts
supersedes: none
---

**What.** A glob is matched after `~` is expanded, with `**` as any depth and a glob that could name a folder holding a protected path judged as that folder; a whole-tree walk over a folder holding a protected path is a hit outside the project; ten more walkers and cmd's `/s` are read.

**Why.** `cat ~/.engram-k*/x`, `grep -r PRIVATE ~`, `find ~ -name '*.pem' -exec cat {} +` and `tar czf out.tgz ~` reached a key folder: the glob check never expanded `~`, and a walk counted only for store roots.

**Result.** 15 glob and 30 walk probes denied, 8 and 21 benign commands allowed, in the unit file; with the walk rule switched off, 36 of its 208 tests fail.

**Consequence.** `rm -rf ~` is now refused by both hooks, an earlier stated limit of ADR 0014.
