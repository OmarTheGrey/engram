---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW61
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/adapters/test/conformance/conformance.test.ts
  - packages/cli/test/doctor.test.ts
supersedes: none
---

**What.** One whole-workspace vitest run of the first pass, beside other agents' runs, failed 62 tests in 23 files: 41 thirty-second timeouts, longer timeouts, and Windows `EPERM` and `EBUSY` on temporary folders.

**Why.** Machine load: the files were the Letta and conformance suites, `doctor`, `doctor-review`, `parity` and the TUI screens in cli, `supersede` in mcp, `attacks` in pi-extension, six runner files, bench's residue check, and core's `dogfood-report`, `crash-windows` and `attestations`.

**Result.** Each file rerun alone passed (adapters conformance 334 passed, 47 skipped; the others all green). None touches the floor's assertions.

**Consequence.** Gates are run one project at a time.
