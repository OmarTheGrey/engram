---
date: 2026-12-01
author: claude-agent
type: failure
card: X22
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/spend-cap.test.ts
  - packages/runner/src/journal.ts
supersedes: none
---

**What.** Two small failures in the fix pass: a Bash heredoc turned a `\n` inside a Python replacement into two characters, so the journal's edit script found nothing and stopped; and one new test's regular expression expected a space where the refusal prints a comma.

**Why.** Caught by the script's assertion and by the test run before any commit.

**Result.** The journal was edited with the Edit tool; the expression now matches the message as printed.

**Consequence.** Nothing.
