---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW17
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/twin-answer.ts
  - packages/core/test/unit/plane/twin-answer.test.ts
supersedes: none
---

**What.** An ask's evidence keeps an item only while it still stands for the asker: owned by the person, active, unchanged since the ask, not withheld from the asker, and, when a grant admitted it, a grant naming the asker still unexpired.

**Why.** The responder speaks after the ask. A withhold, a retirement, a correction or an ended grant made since is the person's latest word, and prose relaying the old version would tell the asker again what the person has since taken back or changed.

**Result.** A dropped item cannot be cited, and an ask with nothing left is answered with the one refusal; `dropped` counts them, to the person only. Tested for an ended grant, a withhold and a new version.

**Consequence.** The asker may always ask again, and gets the items as they stand.
