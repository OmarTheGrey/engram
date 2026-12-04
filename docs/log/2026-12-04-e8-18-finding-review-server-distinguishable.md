---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/delegation.test.ts
  - packages/server/src/attest.ts
  - packages/server/src/keys.ts
  - packages/cli/test/mcp-server-source.test.ts
supersedes: none
---

**What.** Review finding 3: over --server a delegated act was attested as an ordinary request.

**Why.** In-process attestation does not reach a remote server; under the waiver it recorded insecure_loopback, with credentials api_key.

**Result.** Authority calls carry x-engram-delegated: mcp, which a waiver server attests as delegated; `engram key create --delegate` marks a user-sourced key whose events the server attests as delegated; GET /viewer reports `delegate` (make api); engram mcp refuses an unmarked authority key. Tests fail without the header, the server mark or the CLI check.

**Consequence.** A JWT carries no mark yet, and no route shows attestations: two backlog rows.
