---
date: 2026-12-07
author: claude-orchestrator
type: finding
card: TW11
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/withhold.ts\n  - packages/server/src/routes.ts\nsupersedes: none
---

**What.** The review's improvement (F6): a preview, on the "What is held back" screen, of what a given colleague would get for a held item. Skipped.

**Why.** Every route answers as its own actor. A preview as a colleague needs a new act, a read made for another actor that appends no event and decides nothing, and that is a design choice for a card of its own, not a fix pass. Text the screen wrote itself would decide outside core (rule 1). The screen already says a reader is answered as for an item never shared with it.

**Result.** Nothing changed.

**Consequence.** For a later card: a "read as" preview route for an item's owner.
