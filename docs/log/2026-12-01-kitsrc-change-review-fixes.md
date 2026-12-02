---
date: 2026-12-01
author: claude-agent
type: change
card: KITSRC
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/kit/src/index.ts
  - packages/kit/test/kit.test.ts
  - packages/kit/README.md
  - docs/tasks/backlog.md
  - docs/roadmap.md
  - docs/decisions/0047-by-id-read-and-scope-list.md
supersedes: none
---

**What.** The review's three minor findings fixed: the README says a token swapped in after the first check is not checked again (KITSRC-1); a null or empty 2xx `/viewer` body is the `unverified` refusal (KITSRC-2); the backlog row, the roadmap row and ADR 0047's amendment say the card is built (KITSRC-3).

**Why.** The review found no blocker, but a null body threw a raw TypeError, and three documents still described the check as not built.

**Result.** `ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/kit`: 35 passed, two new rows in one test, red before the fix; restoring the old check in place made it fail again.

**Consequence.** `modelSourced` in `packages/cli/src/mcp.ts` keeps the same null-body shape; parity there is optional, left out of this card.
