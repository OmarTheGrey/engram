---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/parity.test.ts
supersedes: none
---

**What.** Two failures in the CLI's parity suite. Its "CLI against a server" surface serves under `--insecure-loopback`, which now refuses `twin ask`, so the operation failed there with 403. And the leak probes per actor through the CLI (one process run per command) passed the shared 30-second timeout once card TW13's four `twin ask` probes were added, on a machine running other agents' suites.

**Why.** The waiver refusal is the card's design; the timeout is load, not a hang.

**Result.** An operation marked `verified` is served with a key of its actor's and the CLI sends it as `ENGRAM_TOKEN`; the per-actor probe tests take 120 seconds, the other parity tests keep 30.

**Consequence.** Parity now covers a credentialed server for the ask.
