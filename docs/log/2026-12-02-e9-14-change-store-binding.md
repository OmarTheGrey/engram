---
date: 2026-12-02
author: claude-agent
type: change
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/cli/src/erase.ts
  - packages/core/test/unit/receipt.test.ts
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** Review finding E9.14-1 (critical) fixed: a receipt binds the store it was issued against, and verify-receipt reads the log's live records in the store back as a positive control.

**Why.** verify-receipt answered valid over an empty folder or a root that did not exist.

**Result.** Each store target carries its kind and `identity`, an HMAC under the log's digest key of what the surface gives (the CLI: `<kind>:<canonical root>`, `realpathSync.native`). Another identity is invalid; no identity, a root that does not exist or does not open, a store missing any live record the log names there, or one holding none, is unchecked. Core and CLI tests: another identity (invalid), an empty store (unchecked), a missing root (unchecked, exit 3), another folder (exit 1), a folder emptied in place (exit 3).

**Consequence.** A receipt of a store with no live record left is unchecked, never valid (decision entry).
