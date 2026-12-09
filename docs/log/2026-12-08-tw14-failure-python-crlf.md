---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/log/2026-12-06-tw11-failure-python-crlf.md
  - packages/core/test/unit/plane/disclosures.test.ts
supersedes: none
---

**What.** An edit made with a Python script on Windows wrote the acceptance test's working copy with CRLF line endings, which git normalised on commit and warned about.

**Why.** Python's text mode writes `\n` as `\r\n` on Windows unless `newline=''` is given, as card TW11 found.

**Result.** The working copy was normalised with `sed`; the committed bytes were LF throughout, and every later scripted edit passed `newline=''`.

**Consequence.** None beyond the habit TW11 recorded.
