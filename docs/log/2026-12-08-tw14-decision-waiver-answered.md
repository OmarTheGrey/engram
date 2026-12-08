---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/server/test/twin-disclosures.test.ts
supersedes: none
---

**What.** `POST /twin/disclosures` answers a self-asserted actor under `--insecure-loopback`, as `/events` and `/withholds` do, rather than refusing it with 403 `unverified_actor` as `/twin/ask` does.

**Why.** An ask reads as the asker with grants others gave, so a self-asserted asker would read as anyone. The record reveals reads by colleagues, but under the waiver anyone may already claim each colleague's id and see that colleague's own reads on `/events`, so answering adds nothing the waiver does not already expose. Refusing would also leave the inspector, which runs under the waiver with `--as`, without the page the thesis demonstration needs.

**Result.** The route test pins it: under the waiver a read is shown attested `insecure_loopback` (badge "self-asserted").

**Consequence.** On a server with credentials the record is the key's actor's own, whatever the body names (403 otherwise).
