---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW9
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/interview.ts
  - packages/cli/test/tui/reach.test.ts
supersedes: none
---

**What.** The first interview screen read the interview as soon as it opened.

**Why.** With a store folder the read adopts it and so asks first; the palette test opens every command and expects no dialog on opening.

**Result.** The reach test failed on `twin interview` with a confirmation on top. The screen now reads on enter, as the profile screen does, its first line saying so; the list asks as a read with a store folder asks, once a session.

**Consequence.** None beyond the screen.
