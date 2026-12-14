---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/tui/frames-memory.test.ts
  - packages/cli/test/mcp-install.test.ts
  - packages/cli/test/doctor.test.ts
supersedes: none
---

**What.** The fix pass's whole `@engram/cli` run failed 55 of 1,755 tests in 18 files. Most were 30 and 60 second timeouts under load (each such file passes alone: 7 files, 212 tests; 7 files, 175 tests). Three causes were real: the events and mcp frames counted one flag fewer than their forms now have; `engram mcp install` did not carry `--noninterference` that `engram mcp` takes; a frame fixture's attestation for a read shown again at seq 13 named another event's id.

**Why.** Attestations now join on the event id, so a fixture whose attestation and event ids disagree shows no mark; the installer carries every flag of `engram mcp` it can.

**Result.** The frames were regenerated (one flag count each); the installer carries the flag; the fixture names the read's id; the doctor list test has 180 seconds for its four runs of every check.

**Consequence.** None.