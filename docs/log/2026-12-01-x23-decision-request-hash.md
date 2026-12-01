---
date: 2026-12-01
author: claude-agent
type: decision
card: X23
chapter: design
pillar: research
hypothesis: H4
evidence:
  - packages/runner/src/research/request-identity.ts
  - packages/runner/src/model/cassette.ts
supersedes: none
---

**What.** A request is compared by its prompt hash: core's `requestHash` over the ModelRequest `transcriptRequest` builds from the transcript pi-ai hands the provider, the hash ADR 0017's cache key is built on, without the store the key names.

**Why.** The card offered the full request pi-ai sends or the prompt hash. The raw transcript carries message timestamps and the session's temporary working directory, which differ between any two sessions, on one store or two, so it could never pass. The prompt hash keeps what reaches the model (system prompt, tool declarations, every message, seed, stream options) and drops only those.

**Result.** Each hash is read from the cassette entry a call hits, after checking that the entry's request hashes to the key the call looked up, so a hash is the call's own request.

**Consequence.** What the provider adds on the wire is not compared; the result's limits say so.
