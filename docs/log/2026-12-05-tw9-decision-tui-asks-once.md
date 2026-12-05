---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW9
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tui/asks.ts
  - packages/cli/test/tui/interview.test.ts
supersedes: none
---

**What.** The terminal interface asks about the interview's answers once a session per workspace, as it asks about a read with a store folder, not before each answer.

**Why.** Every command that changes state asks first (docs/design/tui.md 9.5); twelve dialogs between twelve answers would break the interview's flow, and each answer is the person's own words typed one after another.

**Result.** `askedOnce` and `onceKey` in `asks.ts` extend the read's rule to `twin interview`; its own dialog says what an answer writes. `--list` asks as a read does. The plane still decides and records every answer.

**Consequence.** None beyond the screen.
