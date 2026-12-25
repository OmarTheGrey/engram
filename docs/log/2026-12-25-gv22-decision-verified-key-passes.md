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
  - packages/server/src/auth.ts
  - packages/server/test/admission.test.ts
supersedes: none
---

**What.** A key the process has already verified passes the per-id limit: it is matched by its digest before the limit is read. Every other key, right or wrong, is refused past the limit before its record is read. The per-address limit also counts failed tokens and malformed headers, checked before a token is verified.

**Why.** A per-id limit alone lets anyone who knows a key id lock out its holder with wrong secrets. Only the holder has the right key, so letting a remembered key through leaks nothing to a guesser. A right key not yet verified after a restart waits out the window, a cost stated rather than hidden.

**Result.** The lead's words of 2026-12-13: "close all the open questions using your best judgement give nyour knowledge of the project".

**Consequence.** Behind a TLS proxy every address is the proxy's, so the per-address limit counts it as one client; a forwarded address header is not trusted.
