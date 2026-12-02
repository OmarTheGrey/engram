---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.14
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/receipt.test.ts
  - research/tests/test_erasure_receipt.py
supersedes: none
---

**What.** `tsc` refused the core test's item helper (a `Partial<MemoryItem>` spread over a procedural union), and ruff refused one test line over 100 characters after the result's commit.

**Why.** Typecheck and lint gates.

**Result.** The helper takes no overrides now; the Python test was reformatted in the next commit, which does not change the result's bytes.

**Consequence.** Nothing.
