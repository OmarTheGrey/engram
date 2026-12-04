---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/context.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** A tool's new output is claimed with `wx` and held open; what it writes goes through that handle, and `release` removes the file only while its name still leads to the file made (device and inode compared). The checkpoint and the whole-log report no longer let the CLI write `out`: the command prints its output and the tool writes it through the claim. The erase receipt keeps its rename over the claimed name.

**Why.** The verification's N3: a link swapped in under the name after the claim would have redirected a write by name.

**Result.** A test swaps a hard link to a precious file in under the claimed name: the write and the release leave it untouched.

**Consequence.** The checkpoint file's form is written by the tool, as `log checkpoint --out` writes it; the verify test reads it back OK.
