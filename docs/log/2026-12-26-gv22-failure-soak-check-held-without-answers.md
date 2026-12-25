---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - research/scripts/guard_load.py
  - research/tests/test_guard_load.py
  - research/configs/guard-load.json
supersedes: none
---

**What.** The recheck's smoke run at 600 guards a second got no answer to 951 of 2,160 guards and decided 9, and the admission check still read "holds".

**Why.** The check judged only the answers it had. On a machine whose other work takes about 24 cores, the system refuses connections before the server sees them.

**Result.** A rate where more than 1 percent of the guards got no answer, or none was decided, is "not measured", and the script exits 1; the same run said so. The smoke rate is now 250: at about ten busy cores it refused two thirds of 900 guards and answered every one.

**Consequence.** On a fully starved machine the smoke fails rather than pass. A full run needs an idle one in any case.
