---
date: 2026-12-01
author: claude-agent
type: change
card: TMPLEAK
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/pi-extension/test/attacks.test.ts
  - ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/pi-extension packages/pi-extension/test/attacks.test.ts
supersedes: none
---

**What.** attacks.test.ts removes its own folders after each test: its afterEach disposes the sessions, then removes the harness's session folders (`removeSessionFolders`) and the scratch folders the tests make themselves (`engram-root-`, `engram-forged-`, `engram-protect-`, `engram-cwd-`, now through `scratchDir`), none of which it removed before.

**Why.** The orchestrator's decision of 2026-12-01: the route test leaves `control.txt` in its session folder, and the file should not rely on the harness's removal at the end of the file alone.

**Result.** The file passes 43 tests, one todo; two new tests, run in order, check that a session folder holding `control.txt` and a scratch folder are gone after their test. Mutations: removing either removal from the afterEach fails the second test.

**Consequence.** The file leaves no folder in the temporary folder.
