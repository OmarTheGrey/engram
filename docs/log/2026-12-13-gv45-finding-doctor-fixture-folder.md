---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GV45
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/cli/src/doctor.ts
  - fixtures/team-memory-bench/README.md
  - packages/bench/PINS.md
supersedes: none
---

**What.** The fixture subset was first written to `fixtures/bench/team-memory-bench/`, beside GateMem's, and moved to `fixtures/team-memory-bench/`.

**Why.** `engram doctor` (`checkBenchmarkPins` in `packages/cli/src/doctor.ts`) holds every folder under `fixtures/bench/` that has a `manifest.json` to an upstream commit pinned in `packages/bench/PINS.md`; a benchmark generated in the repository has no upstream commit, so doctor would have failed.

**Result.** The subset keeps GateMem's pattern (a manifest of sha256, a selection rule, a README) in its own folder. PINS.md gained a section for benchmarks generated in the repository, whose pin is the generator, the config and the manifest row.

**Consequence.** Doctor and the layer-6 tests are untouched.
