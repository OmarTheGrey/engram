---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW16
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
  - packages/cli/src/tui/validate.ts
supersedes: none
---

**What.** The TUI's Answer reached `engram review` with the workspace's flags before the word `answer`, so the first dispatch, which read only the first argument, sent it to list, approve and reject's parse, which refused it.

**Why.** The form puts the workspace's flags first, and the TUI's validation picks a command's parse by its first word unless its two words are registered as a subcommand.

**Result.** `reviewCommand` finds `answer` as the first word that is no flag and no flag's value, and `validate.ts` registers `review answer`, `twin ask-person` and `twin asks` as subcommands; the reach test passes.

**Consequence.** None.
