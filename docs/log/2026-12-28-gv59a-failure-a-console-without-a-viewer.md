---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/spec/servers.ts
  - packages/perf/src/world.ts
  - test/e2e/speed-list.e2e.test.ts
supersedes: none
---

**What.** No harness could have started the servers the first list needed.

**Why.** The entries did not say how their server is started, and nothing opened the console's pages.

**Result.** The console's server named no viewer, so nine of thirteen addresses drew only the request for one. The world kept its API keys as hashes alone, so no request could carry one, and a server with keys answered 401. Six routes refuse an actor who only says who they are, and three of them did not say so. The gateway stood in front of a port nothing listens on, and its start was timed to its health.

**Consequence.** The world now makes keys, a signed token and a scripted model, for itself alone. Chromium opens each of the 40 page entries and acts on 133 controls.
