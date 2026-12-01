---
date: 2026-12-01
author: claude-agent
type: change
card: X23
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - packages/runner/src/research/request-identity.ts
  - packages/runner/test/request-identity.test.ts
  - make test-one T=packages/runner/test/request-identity.test.ts
supersedes: none
---

**What.** ADR 0035's request-identity check: the runner opens the files and MCP memory stores; `requestIdentity` replays a runner config on every store it names, hashing each request from the cassette entry it hits, per (item, condition, seed, call); `compareStores` lines the stores up and names the first difference; a node entry and `research/scripts/h4_request_identity.py` make it a MANIFEST row.

**Why.** ADR 0035, decision 1, asks for the check as a rule-9 result; decision 3 makes it Gate D's "two stores".

**Result.** The test file passes 6 of 6. A planted store adding a newline to what it reads back fails at (ckpt_01, C2, seed 1, call 3); one that only lists in reverse passes; the four real stores agree on the committed cassettes, 48 hits, 0 new. Mutation: `agree` ignoring hash equality fails the planted test.

**Consequence.** A new store joins by one name in `STORES` and a recording.
