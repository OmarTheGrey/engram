---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0046-replay-validation-source.md
  - packages/mcp/src/agent/profile.ts
supersedes: none
---

**What.** The two replay tools refuse when the launch actor is self-asserted on a served transport (--http --insecure-loopback), as the HTTP API's 403 unverified_actor does; ADR 0046 gains a dated amendment.

**Why.** ADR 0046 decision 7 takes a replay only from an actor nobody had to believe; stdio's actor is the harness configuration's, as in process.

**Result.** Tested: the deny with its next: line.

**Consequence.** Under --authority model the plane refuses any replay anyway.
