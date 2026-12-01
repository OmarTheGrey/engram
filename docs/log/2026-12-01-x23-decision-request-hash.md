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

**What.** A request is compared by its prompt hash: core's `requestHash` over the ModelRequest that `transcriptRequest` builds from the transcript pi-ai hands the provider. That is the hash ADR 0017's cache key is built on, without the store the key also names.

**Why.** The card offered two choices: the full request pi-ai sends, or the prompt hash. The raw transcript carries message timestamps and the session's temporary working directory. Those differ between any two sessions, on one store as on two, so it could never pass. The prompt hash keeps everything that reaches the model: the system prompt, the tool declarations, every message, the seed and the stream options. It removes only those fields.

**Result.** Each hash is read from the cassette entry a call hits. The check first verifies that the entry's own request hashes to the key the call looked up, so a hash is the call's request, not a stale file.

**Consequence.** What the provider adds on the wire (headers, its own serialisation) is not compared. The result's limits say so.
