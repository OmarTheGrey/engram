---
date: 2026-12-14
author: claude-orchestrator
type: finding
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/procedures.ts
  - packages/core/src/portable.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** The property found two places that broke card TW11's rule that a withheld item is answered as one never shared. `POST /procedures/check` judged an item a withhold keeps from the asker by the promotion gate, whose reason named the item's scope (`person:ann is not a member of person:bob`), where an unknown id answers `item <id> is not one person:ann can access`. The subject access report counted such an item in `granted.withheld`.

**Why.** `checkProcedure` read the item with `itemById` where `Plane.promote` uses `unlessHeld`; `accounted` counted every granted item the subject could not be shown.

**Result.** Both fixed in core, unconditionally: `checkProcedure` now takes the item through `unlessHeld`, and `accounted` skips an item the view's withhold lookup keeps from the subject. No registered run holds a withhold, so no registered byte moves.

**Consequence.** Neither needs a declared entry.
