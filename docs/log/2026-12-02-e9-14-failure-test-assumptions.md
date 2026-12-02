---
date: 2026-12-02
author: claude-agent
type: failure
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/receipt.test.ts
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** Two new tests failed on their own assumptions: a canary search matched the live team item's text, and a store file emptied in place still held a record at its path.

**Why.** Test-writing errors, not the code's.

**Result.** The searches look for the erased items' text; the in-place case deletes the file.

**Consequence.** Nothing.
