---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV47
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/judge-check.json
  - research/configs/h1-table-thesis.json
  - Makefile
supersedes: none
---

**What.** The registered judge-check config named its source run `.engram/runs/pilot-h1-gatemem-live`, the folder of `pilot-h1-gatemem.json` run alone. H1's registered run is the suite `pilot-h1.json` (card PC5), which writes its GateMem arm to `.engram/runs/pilot-h1-live/pilot-h1-gatemem`, where the H1 thesis table reads it. In the paid window the live run would have refused, and COUNT=1 reported the run absent after H1 finished. The how_to, the AGENTS.md line and the Makefile help described the solo run too.

**Why.** The path was written from the member config's name, not from the suite's layout, and no test held it to the Makefile's `H1T_GATEMEM_RUN`.

**Result.** Fixed before the freeze, so no deviation entry: `source.run` is H1T_GATEMEM_RUN's default, a test holds the two together, and `JC_SOURCE_RUN=` names any other folder, which draw.json records.

**Consequence.** A config path to a run is checked against the recipe that writes it.
