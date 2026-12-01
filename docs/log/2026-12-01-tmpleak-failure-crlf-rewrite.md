---
date: 2026-12-01
author: claude-agent
type: failure
card: TMPLEAK
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/conditions.ts
  - packages/runner/src/replay-validate.ts
supersedes: none
---

**What.** The first edit of conditions.ts and replay-validate.ts, made by a Python script with `Path.write_text`, rewrote both files with CRLF line endings.

**Why.** On Windows `write_text` translates newlines; git warned that CRLF would be replaced on its next touch.

**Result.** Both files were converted back to LF before the commit; later scripted edits write bytes.

**Consequence.** None in the commits.
