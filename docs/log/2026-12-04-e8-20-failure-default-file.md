---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.20
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/mcp-cli-tools.test.ts
supersedes: none
---

**What.** The leak probe's whole-log audit report was refused, and the following verification found no report.

**Why.** The tests' clock is fixed, so two exports in one test chose the same default file name, and the tool refuses to write over a file, as designed.

**Result.** The test names its own file, and now asserts that every probed call ran rather than only that its answer held no canary.

**Consequence.** In use the clock moves; a name taken within one millisecond is refused with the path, never overwritten.
