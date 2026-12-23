---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC15
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - fixtures/cassettes/e3-guard-fixture
supersedes: none
---

**What.** The first re-recording of the fixture's cassettes in the fix pass ran through PowerShell's `Select-Object -First 12`, which closed the pipe after twelve lines and stopped the recording: exit -1, 48 of 118 cassettes written.

**Why.** Truncating a recording command's output stops the process on this shell; it is not a filter on a finished run.

**Result.** The folder was deleted and recorded again with the output sent to a file: exit 0, 118 new calls, 10 hits, 118 cassettes, 44 removed and 44 added against the build's (the guard calls only).

**Consequence.** A recording's output goes to a file, never through a truncating pipe.
