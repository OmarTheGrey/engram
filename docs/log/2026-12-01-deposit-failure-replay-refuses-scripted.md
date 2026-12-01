---
date: 2026-12-01
author: claude-agent
type: failure
card: DEPOSIT
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - "ENGRAM_OFFLINE=1 make run CONFIG=research/configs/x1-h1-gatemem.json MODEL=scripted/scripted-1 REPLAY=1"
  - docs/tasks/DEPOSIT.md
supersedes: none
---

**What.** The card's step 6 as written, `make run ... REPLAY=1` on a fixture run's fetched cassettes, cannot run.

**Why.** The only committed cassette folders are scripted, and `REPLAY=1` refuses a scripted model before reading any cassette: a scripted model's cassettes are recorded by `make fixtures`, never by a live run (`packages/runner/src/live.ts`).

**Result.** The command exited 2 with "live run refused: a scripted model's cassettes are recorded by make fixtures, not by a live run". The dry run replayed the fetched folder through the config's own offline replay instead (the dry-run decision entry of this card).

**Consequence.** The fetch's target path is still checked against the runner's own computation, `cassetteFolder` and the colon mapping, for every pilot config (`research/tests/test_fetch_cassettes.py`), so the path `REPLAY=1` reads is tested even though the dry run could not use it.
