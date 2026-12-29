---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV70
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass.ts
  - packages/core/test/unit/no-bypass-names.test.ts
supersedes: none
---

**What.** `echo x > .mcp.json.` overwrote the guarded file, and `echo (gc .mcp.json.)` printed it, past the first form of this card.

**Why.** A dot at a word's end ends a sentence after `echo`, so the words of an `echo` were not read as files. The exemption ran to the end of the command, over the redirect's file and over a command in parentheses.

**Result.** The words `echo` says end at an unquoted `>`, a parenthesis or a backtick, and what a substitution runs inside a quoted text is read as a command.

**Consequence.** Both passed the check before this card too, as every name with a dot at its end did. An exemption made to spare ordinary text is where a rule's holes are; each one here now has a test of its end.
