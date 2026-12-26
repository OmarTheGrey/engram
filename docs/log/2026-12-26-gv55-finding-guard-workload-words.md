---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV55
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/configs/guard-workload.json
  - packages/core/test/db/embedded-postgres.ts
  - docs/research/preregistration.md
supersedes: none
---

**What.** One sentence of `research/configs/guard-workload.json` is no longer true. It says the embedded server is started "with only max_connections set"; since card GV55 it is also started with `log_min_messages=log`.

**Why.** The latency harness starts its server with the core tests' helper, and the helper gained the flag (docs/log/2026-12-26-gv55-finding-log-pipe-fills.md).

**Result.** The file is left as it is, since the pre-registration pins its hash. The flag decides only which messages the server writes to its own log. It changes no setting the config names (`synchronous_commit`, `fsync`), and no table measured with that config is committed.

**Consequence.** Whoever next amends the config corrects the sentence.
