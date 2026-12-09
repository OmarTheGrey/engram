---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW15
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/tag/src/twin.ts
  - packages/tag/test/twin-answer.test.ts
supersedes: none
---

**What.** Review finding 5: `twinRefusalAnswer` took a display name, which a surface knows only for a person who exists, so a refusal's label could tell a real person from a missing one; and "An AI twin of nobody" asserted a twin exists for a person the log never held.

**Why.** The label builder used the same name option on every path.

**Result.** A refusal ignores any display name and names the person by id, as TW13's refusal does, under its own label: "An AI system sent this reply about dana. dana has not reviewed it." The acceptance test's two label assertions were amended to it.

**Consequence.** Other paths still take a display name from the surface, which must pass one only for a person it has shown exists (also logged by the review).
