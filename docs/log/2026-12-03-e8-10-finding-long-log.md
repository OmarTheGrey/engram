---
date: 2026-12-03
author: claude-agent
type: finding
card: E8.10
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - test/e2e/scope-diff.e2e.test.ts
  - "pnpm exec vitest run --config test/e2e/vitest.config.ts test/e2e/scope-diff.e2e.test.ts"
supersedes: none
---

**What.** How the diff scales on card E8.11's 20,000-event log (200 items written, the rest denied).

**Why.** The card asked how it scales; the diff replays the whole log on every call rather than reading the projection.

**Result.** One local run with other agents' load on the machine: `POST /diff` from seq -1, 200 items added, in 47 ms; the screen's compare listing 200 rows in 107 ms (the test prints both and bounds them loosely, 15 s and 30 s). The cost is one pass over the log, linear in its events, then one read filter per item of the scope per side; nothing is cached.

**Consequence.** A log of millions of events would want a checkpointed projection to fold from; none is needed at the pilots' sizes.
