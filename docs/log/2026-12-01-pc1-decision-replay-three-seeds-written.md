---
date: 2026-12-01
author: claude-agent
type: decision
card: PC1
chapter: design
pillar: research
hypothesis: H5
evidence:
  - docs/tasks/lead-decisions.md
  - research/results/h1-pilot-design.json
  - docs/research/preregistration.md
supersedes: docs/log/2026-12-01-pc1-finding-h5-replay-seeds.md
---

**What.** H5's pilot paragraph registers every candidate's replay and the without-arm at seeds 1, 2 and 3, by the lead's answer of 2026-12-01, "Replay at 3 seeds, fund from H1", and drops the open question.

**Why.** The finding showed the replay at one seed could admit no candidate; the lead answered, and card PC3's follow-up resized the design.

**Result.** `pilots.H5.sessions` gives 300 replay sessions with a candidate and 45 without; `pilots.H5.cost` 9.45 to 132.67; `caps.H5` 249.87.

**Consequence.** Card PC9 runs the replay as registered.
