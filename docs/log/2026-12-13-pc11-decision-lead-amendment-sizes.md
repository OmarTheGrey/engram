---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/tasks/PC11.md
  - research/configs/pilot-design.json
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
supersedes: none
---

**What.** The lead's later words of 2026-12-13, relayed: "yeah sure if it keeps the variance check go for it, and if the reference check on gpt is cheap go for it but on gpt 6.1 terra not 5.4"; "i want to keep total spend under 150$ ideally"; "i believe running slices of h1-4 shouldnt weaken the results it's at worse a smaller result"; "nvm the two research systems experiment, run h5, and replace the two expensive models on h4 with suitable medium weights"; "keep muse glimmer please a muse models is something i want to keep"; "keep muse glimmer with gpt oss 20b"; "replace gpt oss with nemotron 3.5 super vl"; "run muse glimmer on 300 items, reported as a seed at the registered test".

**Why.** A smaller budget, and registered tests.

**Result.** Built as consolidated (`sizes`).

**Consequence.** None further.
