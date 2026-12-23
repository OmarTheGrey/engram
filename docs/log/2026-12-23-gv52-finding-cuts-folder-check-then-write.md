---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** The cut tools' refusal of a link or junction at the cuts folder is a check made before the folder is made and before the CLI writes the file, so a link put there in between is not caught. Its message also called any folder that resolves elsewhere a link or junction.

**Why.** Closing the window needs every component opened without following links up to the file's write, in the CLI's writer, a change beyond this card's follow-ups. An agent reaching that folder in between is what the PreToolUse hook already guards.

**Result.** The message now names a link as one and any other folder by where it resolves; the window is left, stated in a comment beside the check.

**Consequence.** Left for a later card of the cut tools (no-follow writes).
