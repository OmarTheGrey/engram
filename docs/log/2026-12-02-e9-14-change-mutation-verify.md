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
  - packages/core/test/unit/log/sqlite-bytes.test.ts
  - packages/cli/test/erase.test.ts
supersedes: docs/log/2026-12-02-e9-14-change-mutation-run.md
---

**What.** The mutation run after the verification: 49 of 49 mutants killed, each applied alone and restored.

**Why.** The verification found the probe write and the three byte detectors unguarded.

**Result.** The review's 13 and the CLI precheck: 15 of 15. The first pass's nine: 9 of 9. The fix pass's twelve: 12 of 12 (one retargeted, as the line moved). This pass's thirteen (the probe write, a directory, an unwritable file, the log and key, case folding, the reclaim order, a thrown reclaim, the rename message, another identity, the three detectors, the confirmation): 13 of 13, the case-folding one after a test naming a log file not yet made.

**Consequence.** Nothing.
