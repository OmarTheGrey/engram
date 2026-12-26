---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/postgres.md
  - packages/core/src/db/postgres.ts
  - packages/core/test/db/tls.test.ts
supersedes: none
---

**What.** The run book told an operator to name TLS as `verify-full` with the provider's root certificate in the URL. The second review tried it: the driver sends `sslrootcert` to the server as a setting, which refuses the connection. The likely way out, `sslmode=require`, accepts any certificate, and the page did not say so.

**Why.** The section was written from the names other clients take, and nothing in the repository spoke TLS to a server.

**Result.** The section says what works: `verify-full`, with `NODE_EXTRA_CA_CERTS` for a private CA; that `require` does not check who answers; that `channel_binding` and its like are left out. A URL naming `sslrootcert` is refused with those words. A test runs all three on an embedded server under a certificate made on the spot.

**Consequence.** Card GV48 tries a provider's own certificate.
