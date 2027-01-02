---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59t
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - scripts/test/temp.ts
  - scripts/test/each-run.global.ts
  - scripts/test/each-file.setup.ts
  - scripts/test/temp.test.ts
  - research/tests/conftest.py
supersedes: none
---

**What.** A test run leaves nothing in the machine's temporary folder, and a test file that leaves anything fails by name.

**Why.** Runs had left some 300,000 folders on the lead's machine, and tests that look at what is left behind failed on each other's.

**Result.** Each run has one folder and each test file one inside it, named in `TMPDIR`, `TEMP` and `TMP`, so the product's folders and those of every process a test starts land there too. `tempFolder()` replaces 242 calls in 176 files. What is left at the file's end fails it. A killed run's folder goes with the next run. Pytest has the same. The guard is shown on real runs: a folder left by hand, one left by a child process, a failing test, an open database.

**Consequence.** The folders already there are the lead's to remove, by `make clean-temp`.
