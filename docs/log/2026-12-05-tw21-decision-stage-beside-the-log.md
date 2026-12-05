---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW21
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/ingest.ts
  - packages/cli/src/secret-places.ts
  - packages/server/src/erase.ts
  - packages/cli/test/ingest.test.ts
supersedes: none
---

**What.** Card TW21 keeps the source cache per log and per person, `<.engram>/ingest/<ingestLogKey(the log's id)>/<personFolder(scope)>/` (the review fix pass tied it to the log), refuses `stage` with `--server`, and makes the cache a protected place.

**Why.** The cache is the person's data outside the log (the plan's rule 10), so the offboarding that erases the log's person must find it; and card TW25's span check trusts it, so no agent's file tool may write it.

**Result.** `engram erase` and POST /erase delete the person's folder after the offboarding and count its files (`outside_log.ingest_cache_files`); a denied offboarding deletes nothing; another person's folder stays. Only staged rows the gate allowed are cached, never a tool's output or a guarded row. Rejected: caching whole transcripts (credentials land in tool results, F2).

**Consequence.** The deletion report's shown form and the erase route gain one optional field (`make api`).
