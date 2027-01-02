---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: GV59t
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/conventions/testing.md
  - packages/adapters/test/conformance/registry.ts
supersedes: none
---

**What.** The round's suites ran on half of the machine.

**Why.** Tests reached their limits on git processes while the processor stood at 54 per cent with 30 to 60 threads waiting.

**Result.** With five suites running, the sixteen efficiency cores were at 99 to 100 per cent and the sixteen threads of the performance cores between 0 and 30. Every affinity mask was full and every priority normal but one, so the system had placed them; why is not proved. The same seventeen Letta writes took 41, 57 and 13 seconds as placed, and 8.2 and 8.0 held to the performance cores.

**Consequence.** Seconds are compared only between runs on the same cores; the card's comparison rests on counts. The round's queue holds its priority runs to the performance cores. The repository's own scripts set no affinity, since another machine's cores are not this one's.
