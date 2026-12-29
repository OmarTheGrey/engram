---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/run/console.ts
  - packages/perf/baseline/samples.jsonl
supersedes: none
---

**What.** The baseline first said a filter of the console's table took 53 s. It sends no request and takes 22 ms.

**Why.** Five pages were brought to their state together, each waiting half a minute on one server that answers in turn. The harness gave up waiting after a minute, acted, and took the pages' late answers for the act's. Screens of the terminal that take 28 s were given 20.

**Result.** Nine controls and the refused cells were taken again with two pages at a time and a wait of minutes. A filter and a link are now inside their budget, a row's click takes 1.3 s and a refresh 27 s. The dropped samples are not committed, and each repeated cell is marked.

**Consequence.** A slow row whose own counts say it did nothing is a fault of the measurement until shown otherwise.
