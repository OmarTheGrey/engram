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

**What.** This change builds ADR 0035's request-identity check. The runner can now open the files and MCP memory stores. `requestIdentity` replays a runner config on every store it names and hashes every request from the cassette entry it hits, keyed per (item, condition, seed, call). `compareStores` lines the stores up and names the first call that differs. A node entry point and `research/scripts/h4_request_identity.py` turn the result into a MANIFEST row.

**Why.** ADR 0035, decision 1, asks for the check as a rule-9 result. Decision 3 makes it Gate D's "two stores".

**Result.** The test file passes 6 of 6. A planted store that adds a newline to the text it returns fails the check at (ckpt_01, C2, seed 1, call 3). A store that only lists in reverse order passes. The four real stores agree on the committed cassettes, with 48 hits and 0 new calls. Mutation: making `agree` ignore whether the hashes are equal fails the planted test.

**Consequence.** Adding a store is one name in `STORES` plus a recording.
