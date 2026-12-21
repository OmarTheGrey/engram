---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
supersedes: none
---

**What.** The new test that a milestone with its line endings changed still matches its tagged copy failed on Windows: `write_milestone` wrote the file with Python's text mode, which writes each "\n" as "\r\n" there, so the committed bytes already held "\r\n" and the test's change made "\r\r\n".

**Why.** `Path.write_text` translates newlines to the platform's; the manifest hashes text with "\r\n" made "\n", but a milestone written on Windows and one written elsewhere would differ in bytes.

**Result.** `write_milestone` writes bytes with "\n" on every platform; the tag check compares the two copies with "\r\n" made "\n", so a checkout's line-ending setting cannot part them. The test passes.

**Consequence.** The milestone the orchestrating session writes at the tag has the same bytes on any machine.
