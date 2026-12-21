---
date: 2026-12-21
author: claude-orchestrator
type: change
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/visible.ts
  - packages/core/src/audit/report.ts
  - packages/core/src/diff.ts
  - packages/server/src/disclosure.ts
  - packages/server/test/noninterference.test.ts
supersedes: none
---

**What.** All of the sixth check's findings are closed:
- The audit counts follow the timeline's predicate.
- A withheld victim is dropped, not nulled.
- `kept` is narrowed to readable victims.
- Event ids are pinned to the asker's items.
- Reworded entries are checked.
- A later withhold drops the eviction.
- A diff's side seq comes from shown events only.

Nothing is left open.

**Why.** The fifth pass hid ids but left counts.

**Result.** Pilot-run code edited: `packages/core/src/visible.ts`, `diff.ts`, `audit/report.ts`, `plane/retention.ts` and `policy/retention.ts`. The option is absent from the presets, and the drop rule needs a withhold in force. But a viewer's audit statement now counts a move out of a scope as the timeline shows it, even with no withhold, so older viewer reports stopped verifying. The seventh pass versions the rule. Seven plants, all caught.

**Consequence.** A seventh review.
