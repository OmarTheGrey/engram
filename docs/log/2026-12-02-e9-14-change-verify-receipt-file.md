---
date: 2026-12-02
author: claude-agent
type: change
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
  - packages/cli/test/erase.test.ts
supersedes: docs/log/2026-12-02-e9-14-change-receipt-written-first.md
---

**What.** Verification finding E914V-1 fixed: `engram erase --receipt` refuses before erasing a target that is a directory, an existing file it cannot write, the log, its write-ahead log or shared memory, or the --key file; it writes the receipt before --reclaim; a failed reclaim leaves the receipt standing; a failed rename names the temporary file.

**Why.** A directory, a read-only file or the log as target erased first and left no receipt in place; a reclaim that failed left none at all.

**Result.** Paths are compared by real path, case-insensitively on Windows and macOS. A reclaim failure exits 1 saying verify answers unchecked until the log is reclaimed. Tests: each refused target exits 2 with every record kept and the key file intact; a folder whose temporary name is taken exits 2; the rename message; the receipt-before-reclaim order.

**Consequence.** The help and AGENTS.md say what is now refused.
