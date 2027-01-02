---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59t
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - scripts/test/adapter-wrappers.test.ts
  - scripts/test/pi-import-rule.test.ts
supersedes: none
---

**What.** `adapter-wrappers.test.ts` failed in whole runs of the scripts project and passed alone; card PC21 met it too.

**Why.** It walked the source folders and read every TypeScript file, while `pi-import-rule.test.ts` writes lint probes beside the sources and removes them. A probe listed and then gone is a file that cannot be read.

**Result.** The sources are now listed by git, tracked and new, without what it ignores, and the probes are ignored. The listing is the folders' own: 1,732, 42 and 32 files both ways. With a process writing and removing a probe without pause (43,780 of them), the two tests passed together in eight runs of eight; the code before failed in three of three. Neither test checks less.

**Consequence.** A test that reads the repository's sources lists them by git.
