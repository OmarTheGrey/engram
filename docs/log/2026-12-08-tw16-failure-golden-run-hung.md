---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW16
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/ask-owner.golden.json
supersedes: none
---

**What.** The first attempt to write the byte-for-byte golden hung for minutes: the shell command began with `cat > /tmp/gen.mts` and no input, which waited on standard input, so the test never started.

**Why.** A stray redirection left in a command line.

**Result.** The process was stopped and the golden written by a temporary test on the base's code before any source file changed (`git status` showed only the new test files), then that temporary test deleted.

**Consequence.** None.
