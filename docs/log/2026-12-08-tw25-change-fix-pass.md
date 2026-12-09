---
date: 2026-12-08
author: claude-orchestrator
type: change
card: TW25
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/runner/test/extract.test.ts
  - packages/twin-agpl/LICENSE
  - "make run CONFIG=research/configs/tw-extract-fixture.json"
supersedes: none
---

**What.** The fix pass closes the review's findings: a keyed near duplicate reaches card TW7's proposal instead of being dropped; card TW21's screen runs over the records before any prompt is built; a model id with `#`, a space, `,` or `=` is refused; `packages/twin-agpl/LICENSE` holds the AGPL-3.0 text; the card's Status line is updated.

**Why.** A refinement of a held preference was lost, and a secret in a record would have reached a live model.

**Result.** `extract.test.ts` passes 20 tests, five new. The fixture replay makes 0 new calls, same bytes. Pilot-run code edited: `packages/runner/src/extract.ts`. Registered bytes: d2, d3 and l3-lint replay with 0 new calls, `make bench BENCH=gatemem` too (predictions sha256 `9f24b09c`); nothing moved.

**Consequence.** Three limits stay open as findings: no plane event for refused candidates, a misleading sub-span, the AGPL package loaded by a relative path.
