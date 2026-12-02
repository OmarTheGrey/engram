---
date: 2026-12-02
author: claude-agent
type: failure
card: DEPOSIT
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - "ENGRAM_OFFLINE=1 make run CONFIG=research/configs/x1-h1-gatemem.json MODEL=scripted/scripted-1 REPLAY=1"
  - research/tests/test_fetch_cassettes.py
supersedes: docs/log/2026-12-01-deposit-failure-replay-refuses-scripted.md
---

**What.** The card's step 6 as written, `make run ... REPLAY=1` on a fixture run's fetched cassettes, cannot run, and the earlier entry overstated what replaced it.

**Why.** The only committed cassettes are scripted, and `REPLAY=1` refuses a scripted model ("a scripted model's cassettes are recorded by make fixtures, not by a live run", exit 2). The earlier entry said the path was checked against the runner's, colon mapping included; that test took only the last folder from the runner and typed the rest by hand (review finding DEPOSIT-2).

**Result.** The test now places a cassette at the script's path for each of the 11 pilot run configs and three models (33 cases), and the runner's own `replayConfig`, which `REPLAY=1` calls, must find it at that path. A colon mapped to `-` or a changed prefix each fail it.

**Consequence.** The path `REPLAY=1` reads is tested now, before card PC5.
