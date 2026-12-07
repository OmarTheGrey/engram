---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/operations.test.ts
supersedes: none
---

**What.** `packages/server/test/operations.test.ts`, "a user-sourced member erases", failed once in a full run of the server project and passed three times alone. It asserts the erasure statement contains none of the canary's words, among them "4417"; that run's receipt subject, an HMAC under a digest key drawn fresh for the log, happened to contain "9f44173907".

**Why.** A random hex string of the statement's length holds a given four digits by chance about once in a few hundred runs.

**Result.** Not fixed here; no code of card TW8 is on that path.

**Consequence.** A backlog note for the receipt tests: search for the canary in the statement's text fields, not in its hashes.
