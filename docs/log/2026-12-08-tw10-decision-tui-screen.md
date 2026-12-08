---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW10
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/twin.ts
  - packages/cli/src/tui/screens/profile.ts
  - packages/cli/src/tui/screens/surfaces.ts
  - packages/cli/src/tui/screens/memory.ts
  - packages/cli/src/tui/keys.ts
supersedes: none
---

**What.** `TwinScreen` extends card TW6's `ProfileScreen`, keeping its fields and its Interview, Confirm a guess and Ask buttons, and replaces it as the screen of `twin profile`: the entry moved from `memory.ts` to `surfaces.ts`, where the card puts it. The keys are `e` correct, `x` retire, `m` confirm, `w` withhold and `u` release, on the profile screen only. After an act the profile is read again with `runNow`, not through the router's question.

**Why.** One profile screen is clearer than two, and the TW6, TW8, TW9 and TW13 paths through its buttons keep working. Memory screens are looked up before surface screens, so the entry had to move. A read with a store folder asks every time through `act`, and the act's question already says the profile is read again.

**Result.** The reach, keys, confirm, interview and screenshot tests pass unchanged.

**Consequence.** `profile.ts` is now a base class.
