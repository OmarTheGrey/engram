---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW9
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/pi-package/src/interview.ts
  - packages/pi-package/src/extension.ts
  - packages/pi-package/test/unit/interview.test.ts
supersedes: none
---

**What.** In pi the interview is the command `/engram-interview`, registered by the pi package's extension, beside the template `/twin-interview` that introduces it.

**Why.** pi 1.3.0 gives a command the person's typed text with no model between: `pi.registerCommand` and `ctx.ui.input` (or `ctx.ui.editor` for a list), dialogs the model neither sees nor fills. A template and a command cannot share a name. `packages/pi-extension` stays untouched, as the card's guard asks.

**Result.** Each typed answer is written as the person, source `user`, through the workspace's plane; every event is mirrored as `engram.event`. No tool is registered, so no tool call can supply an answer (tested). Escape stops; with no dialog (print mode) it writes nothing and names the terminal command.

**Consequence.** Card TW27's handover interview can register beside it.
