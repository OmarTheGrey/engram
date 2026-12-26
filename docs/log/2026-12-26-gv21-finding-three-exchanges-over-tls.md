---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV21
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/bench/guard-round-trips.test.ts
  - docs/postgres.md
supersedes: none
---

**What.** The second review counted a warm guard over TLS (`sslmode=require`) at a proxy of its own, its chunks held 60 ms: three exchanges at k 5 and at k 20, as in clear text and as the worker counts.

**Why.** The committed proxy reads the protocol's messages to count, which it cannot under TLS, so its tests run in clear text.

**Result.** The count of three holds under TLS, by that probe, not by a committed test. The run book's caution stays: a batch larger than the TLS socket's buffer may take one exchange more, by reading the driver.

**Consequence.** Card GV48 counts it on a managed database.
