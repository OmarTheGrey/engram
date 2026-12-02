---
date: 2026-12-01
author: claude-agent
type: decision
card: KITSRC
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/kit/src/index.ts
  - packages/kit/test/kit.test.ts
supersedes: none
---

**What.** A pass and a refusal are kept for the kit's life; a `/viewer` request that failed (thrown, or any answer that is not 2xx, a 401 among them as an `EngramCallError`) is forgotten, and the next call asks again.

**Why.** The card says once per kit and cached. The server's answer is a fact about the client's key; an outage is not, and keeping it would disable the kit. A 401 means the server accepts no credential the client sends, which every call would meet anyway, so it is the server's error, not the kit's refusal.

**Result.** `packages/kit/test/kit.test.ts`: a thrown fetch, then a 503, then a user-sourced answer give three requests and end in the refusal.

**Consequence.** A client whose `fetch` swaps its token for one of another source after a pass is not checked again; the server still stamps that token's source. Give a kit a fixed key.
