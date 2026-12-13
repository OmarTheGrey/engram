---
date: 2026-12-13
author: claude-orchestrator
type: change
card: GV45
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - docs/research/team-memory-bench.md
  - docs/research/preregistration.md
  - packages/bench/PINS.md
  - research/configs/results-register.json
  - research/configs/claims.json
  - AGENTS.md
supersedes: none
---

**What.** The team-memory benchmark's datasheet, proposal P8 in the pre-registration's proposed amendments, a PINS.md section for benchmarks generated in the repository, a results-register section, a claim at the tier measured model-free, and two commands in AGENTS.md and CLAUDE.md.

**Why.** The project's rule is that a benchmark is proposed in the pre-registration before any run, and a new MANIFEST row needs its register section and a claim it backs.

**Result.** P8 is marked proposed and not registered and changes nothing else in the file. The claim says only that the data set exists, regenerates byte for byte and passes its own checks. The datasheet proposes CC BY 4.0 for the data and Apache-2.0 for the code, the lead's to confirm.

**Consequence.** A later card registers any experiment on the test split; card PC11's P7 lands before P8 on rebase.
