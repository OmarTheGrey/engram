---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/ask-owner.golden.json
supersedes: none
---

**What.** Edits made with Python's text mode on Windows wrote CRLF line ends into eight files, and the byte-for-byte golden `ask-owner.golden.json` failed on them.

**Why.** Python's default newline translation on Windows; git reported "CRLF will be replaced by LF" for each.

**Result.** Converted back to LF with sed; every later edit opened files with `newline=""`. The golden passes.

**Consequence.** Note for builders on Windows: open with `newline=""`.
