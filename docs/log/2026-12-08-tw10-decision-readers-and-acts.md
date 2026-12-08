---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW10
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/view/src/twin.ts
  - packages/ui/src/TwinProfile.tsx
  - packages/cli/src/tui/screens/twin.ts
supersedes: none
---

**What.** Who can read each line is asked of the plane per line (`POST /who-can-read/item`, `engram who-can-read`), and what is held back from `POST /withholds`; both append no event. The terminal runs them as looks (`peek`), outside the session's summary. Which acts a line offers (a guess offers confirm, a note no correct, a withheld line release, a line outside the person scope no withhold, a colleague nothing) is an affordance, not a rule.

**Why.** The card asks for each line's readers, and the plane alone knows them (a withhold closes a line to a grantee). Offering every act on every line would invite refusals the person did not need to see; hiding one the plane would allow costs a click elsewhere.

**Result.** Every act is still decided by the plane, and a refusal is shown with its rule and reason (the e2e test confirms a guess another surface confirmed first).

**Consequence.** None.
