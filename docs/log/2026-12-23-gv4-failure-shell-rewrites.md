---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV4
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/principal-snapshot.test.ts
  - packages/core/src/plane/principal.ts
supersedes: none
---

**What.** Two edits in the fix pass broke files on the way. A PowerShell double-quoted here-string expanded a template literal's placeholder in the property file, so the test failed to parse. A Python script's `write_text` on Windows wrote CRLF line endings into principal.ts.

**Why.** PowerShell interpolates `$` inside double-quoted here-strings; Python's text mode writes the platform's line ending.

**Result.** Both found before any gate ran: the parse error by the first test run, the line endings by git's warning. Repaired, and the file normalised to LF.

**Consequence.** Edits now go through single-quoted strings or the editor, and scripts write bytes.
