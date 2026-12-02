---
date: 2026-12-01
author: claude-agent
type: decision
card: DEPOSIT
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - docs/conventions/deposit.md
  - "ENGRAM_OFFLINE=1 make fetch-cassettes RUN=x1-h1-gatemem DEPOSITS=.engram/deposits/x1-h1-gatemem"
  - "ENGRAM_OFFLINE=1 make run CONFIG=.engram/deposit-dry-run/x1-h1-gatemem.json RUN_OUT=.engram/runs/deposit-dry-run-x1-h1-gatemem"
supersedes: none
---

**What.** Card DEPOSIT's step 6 dry run replays the fetched folder through the fixture config's own offline replay, from a copy of `research/configs/x1-h1-gatemem.json` whose only change is `cassettes`, instead of `make run ... REPLAY=1`.

**Why.** `REPLAY=1` refuses a scripted model by design (`packages/runner/src/live.ts`), and no live cassettes exist before card PC5; the card forbids changing the runner.

**Result.** The 56 cassettes of `fixtures/cassettes/x1-h1-gatemem`, packed, removed, placed where a download lands and fetched offline: "56 cassette files unpacked", then "already present, left as it is". The replay printed "20 sessions ... model calls: 0 new, 56 from cassettes"; its `results.jsonl` (sha256 `9ac923fd...`) equals the committed config's replay byte for byte.

**Consequence.** `REPLAY=1` on a real deposit is first exercised by card PC5's sandbox trial.
