---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.20
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/handshake.ts
  - packages/cli/src/erase.ts
supersedes: none
---

**What.** Twice a scripted edit wrote a line break where the source needed the two characters of an escape, breaking a string literal (the erase command's output in Phase A, the handshake helper in Phase B).

**Why.** The shell passed the edit script's escapes through as line breaks.

**Result.** Both were caught at once by the compiler or the review of the edit, and fixed by hand.

**Consequence.** Edits that carry escapes are made with the editor, not a script.
