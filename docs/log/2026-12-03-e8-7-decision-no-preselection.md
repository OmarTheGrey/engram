---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/Findings.tsx
  - packages/view/src/findings.ts
  - test/e2e/findings.e2e.test.ts
supersedes: none
---

**What.** The findings view preselects no action: the button waits for a choice, and a note names the action that usually answers the lint; a retire asks first, naming the item and its owner (or that its owner is not shown), and the question takes the focus.

**Why.** Review findings E8.7-2 and E8.7-10: a preselected one-click retire could delete the last copy of a duplicate, or another member's item.

**Result.** The e2e checks no radio is checked and the button is disabled, that Keep it writes nothing, and that the keyboard reaches Retire it; with the confirmation removed the keyboard retire test fails.

**Consequence.** Nothing else.
