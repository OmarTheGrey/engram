---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: TW18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/adapters/src/letta/index.ts
  - "make lint"
supersedes: none
---

**What.** `make lint` failed once (exit 2) after the Letta adapter change: biome wanted the widened import from `./git.ts` in `packages/adapters/src/letta/index.ts` on one line.

**Why.** The import was split by hand and the formatter was not run before the gate.

**Result.** `pnpm exec biome check --write` on the changed files fixed it; `make lint` then passed (exit 0) and the Letta tests passed again, 148 with 4 skipped.

**Consequence.** Nothing beyond the fix.
