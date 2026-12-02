---
date: 2026-12-02
author: claude-agent
type: change
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/receipt.test.ts
  - packages/cli/test/erase.test.ts
  - packages/cli/test/tui/asks-erase.test.ts
supersedes: docs/log/2026-12-01-e9-14-change-mutation-check.md
---

**What.** Review finding E9.14-4 fixed: 36 mutants, each applied alone to a scratch-free copy and restored, killed by the test meant to kill it.

**Why.** The review found 13 of its 22 mutants surviving, and the CLI's chain precheck untested.

**Result.** The review's 13 survivors, rebuilt from its descriptions, and the CLI precheck: 15 of 15 killed. The first pass's ten at their current lines: 9 of 9 counted, one rerun after a filter fix (a `(` read as a regex group), all killed. The fix pass's own checks (identity, positive control, sealed flag, trusted keys, slack, unread bytes, receipt folder, confirmation, error words): 12 of 12. In all 36 of 36.

**Consequence.** The 2026-12-01 entry described only its own ten.
