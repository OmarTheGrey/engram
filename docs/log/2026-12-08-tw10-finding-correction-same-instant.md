---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW10
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/cli/scripts/tui-screens.ts
supersedes: none
---

**What.** A correction of a fact written in the same instant is refused, `engram/twin/slot/review`: the older fact would be closed at its own start.

**Why.** Card TW7 closes the slot's fact at the new fact's start; a fact whose `valid_from` equals that start would have an empty window, so the keyed write sends it to review and writes nothing.

**Result.** The screenshot's facts are written with `--valid-from 2026-10-01`, as a person's facts are older than their correction. The screen showed the refusal with its rule and reason before that, as it should.

**Consequence.** None; it is TW7's rule working.
