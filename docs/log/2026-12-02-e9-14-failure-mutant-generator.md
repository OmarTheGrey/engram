---
date: 2026-12-02
author: claude-agent
type: failure
card: E9.14
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
supersedes: none
---

**What.** The first run of this pass's mutants did not start: the generator wrote real newlines into Python strings; and one earlier mutant named a line this pass moved, so it never ran.

**Why.** Generating code through an escaped string, and a mutant table that outlived its line.

**Result.** The block was written as a file and the moved mutant retargeted; both reruns killed.

**Consequence.** Nothing.
