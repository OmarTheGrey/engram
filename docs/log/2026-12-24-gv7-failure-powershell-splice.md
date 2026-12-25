---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
supersedes: none
---

**What.** A PowerShell splice read a block file that did not exist yet; the error did not stop the command, so the fetch section of text-index.ts was written out empty. It was noticed by the diff at once and rewritten whole with the new section. A later replace on a one-line match also failed (a string indexed as characters) and changed nothing.

**Why.** PowerShell continues after a non-terminating error.

**Result.** Later splices check the file and the markers first, or run as node scripts.

**Consequence.** None in the committed code.
