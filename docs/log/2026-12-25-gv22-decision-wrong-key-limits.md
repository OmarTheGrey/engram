---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV22
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/keys.ts
  - packages/server/src/admission.ts
  - packages/server/test/admission.test.ts
supersedes: none
---

**What.** An API key this process already verified passes the wrong-key limits. Tokens are not limited. A forwarded address header is not trusted.

**Why.** A limit per key id alone lets anyone who knows an id lock out its holder. Checking a token is cheap, and behind a TLS proxy every client has the proxy's address, so counting bad tokens would let one client lock out every other's good ones.

**Result.** The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Consequence.** Open: behind a proxy, or for a known id, steady wrong keys can keep a right key waiting if this process has not yet verified it, such as after a restart. Before the card the same flood cost a scrypt each. Naming a trusted proxy's address header would close most of it.
