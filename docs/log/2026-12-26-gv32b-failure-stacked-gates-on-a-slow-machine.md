---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/leakage.test.ts
  - packages/server/test/noninterference.test.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** On the stacked tree the first whole runs of seven suites failed about 200 tests, nearly all on time limits. The processor ran near 65 per cent of its rated speed, and up to seven suites ran at once.

**Why.** Windows was set to save power. Files that start git or node, or use the disk, slowed most.

**Result.** Rerun whole, the CLI exits 0; the rest failed two tests, b3 and lint-faults. The pull request lists each file that then passed alone, and those that did not. The leakage row passed with its suites run in turn, byte for byte the committed file. One failure was real: the row's MANIFEST cell named a commit from before the rebase; it is corrected.

**Consequence.** No limit was raised. The denied-id test is card GV54's item 17.
