---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/auth.ts
  - packages/kit/src/index.ts
  - packages/kit/README.md
supersedes: none
---

**What.** A framework kit given a user-sourced key writes as `user` on a credentialed server.

**Why.** ADR 0047 decision 6 fixes the kit's source at `model`; ADR 0042 decision 4 has the server use the credential's source, which `bindActor` does.

**Result.** The kit README's "The kit forces source `model` either way" is false; the kit has no check like `engram mcp`'s `modelSourced`.

**Consequence.** Question 2 for the lead; then a follow-up of card E8.14.
