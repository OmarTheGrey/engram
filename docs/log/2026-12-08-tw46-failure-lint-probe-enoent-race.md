---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW46
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - scripts/test/core-determinism-rule.test.ts
  - scripts/test/pi-import-rule.test.ts
  - "pnpm exec vitest run --project @engram/core --project scripts"
supersedes: none
---

**What.** The review's first run of `pnpm exec vitest run --project @engram/core --project scripts` on card TW46's branch failed once in `core-determinism-rule.test.ts` with ENOENT on a `.lint-probe-*` file under `packages/core/src`; the file passes alone and on rerun.

**Why.** `pi-import-rule.test.ts` writes and deletes `.lint-probe-<pid>-<n>.ts` files in `packages/core/src` while the determinism test walks that folder in another worker; its walk calls `statSync` on every entry before the `.lint-probe-` filter applies, so a probe deleted between listing and stat throws.

**Result.** The fix pass's run of the same command passed, 212 files and 6,236 tests, exit 0: the race is timing-dependent. TW46 touches neither test.

**Consequence.** The walk should skip probe names before stating them, in a card of its own for the lead to assign.
