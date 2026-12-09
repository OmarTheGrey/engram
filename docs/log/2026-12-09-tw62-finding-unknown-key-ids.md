---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/person-acts.ts
  - packages/server/src/keys.ts
  - packages/server/test/contract.test.ts
supersedes: none
---

**What.** Review finding 7: `/keys/record` recorded any id the caller named, so the log could name keys that never existed.

**Why.** A record is evidence that a key outranking the agent exists.

**Result.** `Plane.recordKey` takes a key lookup and refuses under `engram/key/unknown` an id no key file holds active, one described otherwise, and an agent's record of a key not marked as made on its plan. Over HTTP the server's own key file decides; in process the MCP session names the file it wrote; under the waiver there is none, so every record is refused.

**Consequence.** An agent's key recorded over `--server` must be in the server's key file.
