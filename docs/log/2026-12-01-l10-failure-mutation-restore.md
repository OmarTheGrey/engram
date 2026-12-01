---
date: 2026-12-01
author: claude-agent
type: failure
card: L10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/lint/model.ts
  - "make test-one T=packages/core/test/unit/lint/model.test.ts"
supersedes: none
---

**What.** The mutation check's first restore did not restore: the mutated prompt (the new line moved after the "consistent" rule) stayed in `model.ts` after the check.

**Why.** The shell line backed the file up to one path or, failing that, another, and restored from the second; the first copy succeeded, so the restore read a file that did not exist, and its error was silenced.

**Result.** Caught before any commit or regeneration by reading `git diff` after the check; the file was restored from the real backup and the test passed again (43 passed). No cassette or result was recorded from the mutated prompt.

**Consequence.** A mutation check backs up and restores from one fixed path, and the diff is read before moving on.
