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
  - packages/core/src/no-bypass/paths.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
supersedes: none
---

**What.** Verification finding N5: three crafted commands under the length bound and naming no anchor ran 133 s, 101 s and 254 s and were allowed past a hook's 60 s timeout.

**Why.** Work grew as words times folders times variants times roots, and each unique path cost file system calls.

**Result.** A work budget of 800,000 units and a text budget of 8,000,000 characters refuse past their bound; existence, real paths and glob regexes are cached. The three are refused in 134, 33 and 87 ms (the verification's worst.mts); a command just under the budget takes about 2 s. Removing the budget fails 4 tests.

**Consequence.** The budget is the safeguard; the length bound stays as a cheaper first refusal.
