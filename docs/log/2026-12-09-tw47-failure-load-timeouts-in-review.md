---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW47
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/policy/secrets.test.ts
  - scripts/test/no-docker.test.ts
  - packages/mcp/test/supersede.test.ts
supersedes: none
---

**What.** In review of card TW47, `secrets.test.ts`'s timing test and `no-docker.test.ts` failed while other agents ran heavy gates on the same machine.

**Why.** Both bound a wall-clock time, which a loaded machine exceeds; neither touches the packs.

**Result.** Each passed when run alone. In this fix pass `supersede.test.ts` timed out at 30 seconds (and could not remove its temporary folder, EBUSY) while the core project ran beside it, and passed alone, 11 tests.

**Consequence.** A timing failure under load is rerun alone before it is read as a regression.
