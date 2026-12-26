---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/postgres-worker.ts
  - packages/core/test/db/reconnect.test.ts
supersedes: none
---

**What.** With two hosts in the URL and the server away for a second, a call blocked the process for five seconds and failed, where with one host it was answered in 1.75. An open with both hosts down named a timeout after a minute, not the refusal. The second review measured both.

**Why.** The driver keeps a failed connection's error to itself while its list has a next host. Since each link opens one socket, that host was never tried, and the attempt was never rejected.

**Result.** The driver is told of one host; the link's socket turns between the URL's hosts, as it already did. A test rides out an outage of 1.5 seconds with one host and with two, and reads ECONNREFUSED when every host is down.

**Consequence.** The run book's promise of backoff holds for both forms.
