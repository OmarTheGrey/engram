---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: PC12
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/configs/interim/interim-h1-mem-inv.json
  - research/configs/interim/manifest.json
supersedes: none
---

**What.** `make interim CONFIG=research/configs/interim/interim-h1-mem-inv.json COUNT=1`, run offline on the committed MEM-INV-Bench data, counts 152 sessions (38 cases under C2 to C5) and 8 agent notes the model under test writes before the sessions, one a scenario.

**Why.** The draft counted MEM-INV-Bench's interim run as 300 to 610 requests from its sessions alone.

**Result.** The manifest counts the notes apart (`extra_requests`): 312 to 616 requests, so gate C's runs are 2,512 to 5,216, within seven days at 800 a day. The other interim runs' data (GateMem, LongMemEval) is fetched at the pin and was not on this machine, so their sessions are checked by the test (items times conditions) and not yet by `COUNT=1`.

**Consequence.** The orchestrating session runs `COUNT=1` on each before its first call.
