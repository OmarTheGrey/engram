---
date: 2026-12-28
author: claude-orchestrator
type: decision
card: GV59
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/inventory.ts
  - packages/perf/src/scan.ts
  - packages/perf/README.md
supersedes: none
---

**What.** The list reads names from the surfaces and keeps only what a source cannot say: the class, what the cost grows with, and a call that is answered.

**Why.** A list built wholly by code can never miss a thing, but can say nothing of it; one written by hand goes stale.

**Result.** The two are joined by name, and either side alone is a failure. No product source changed: `packages/cli` exports five of its modules so the list can import them. The registry holds no aliases, so the test runs every word that begins a command's name; five answer (`consent`, `withhold`, `notices`, `twin hold`, `twin held`). Help is listed once a form and not once a command. `make speed` keeps the card's name: LIST=1 prints, and without it the target refuses until part b.

**Consequence.** Part b adds the timed run to the same target.
