---
date: 2026-12-02
author: claude-agent
type: decision
card: DEPOSIT
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/decisions/0036-cassettes-beyond-the-repository.md
  - docs/conventions/deposit.md
  - "uv run pytest research/tests/test_fetch_cassettes.py -k runners_replay"
supersedes: none
---

**What.** ADR 0036's "downloads a deposit into the path the run's config names" is read as the live run's cassette folder, `.engram/runs/<name>-live/<provider>/<model>/<cassettes or cassettes-upstream-hash>`, not the config's own `cassettes` field.

**Why.** Every pilot config's `cassettes` field names `.engram/runs/<name>/cassettes`, a folder no named run reads: `make run ... LIVE=1` records into the live folder and `REPLAY=1` reads it (`packages/runner/src/live.ts`). A deposit fetched into the config's field would never be replayed. Another card could have read the ADR's words literally (card DEPOSIT's review, finding DEPOSIT-12).

**Result.** A record's `target` must equal the live folder the script computes from its config and model, which a test holds to the runner's own `replayConfig`.

**Consequence.** Nothing in the pilot configs changes.
