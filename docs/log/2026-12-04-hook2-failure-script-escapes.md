---
date: 2026-12-04
author: claude-agent
type: failure
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/log/2026-12-04-hook2-failure-script-escapes.md
supersedes: none
---

**What.** Two edit scripts failed: one written with backslashes in non-raw Python strings matched nothing, and a sed repair of it mangled the regular expressions.

**Why.** Python read `\]` and `\x60` as escapes; sed's own escaping then compounded it.

**Result.** The edits were redone from a script file with raw strings; the source was checked against the original regular expressions by eye and by the 246 existing no-bypass tests.

**Consequence.** Edits with regular expressions go through raw-string scripts written to a file.
